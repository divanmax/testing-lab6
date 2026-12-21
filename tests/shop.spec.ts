import { test, expect, type Page, type Locator } from '@playwright/test';
import { totals, parseMoney } from './money';

type Product = {id:string, name:string, price:number};
const name = process.env.STUDENT_NAME || '';
const group = process.env.STUDENT_GROUP || '';
const api = '/api/v1';
const code = 'STUDENT10';
const button = (p:Page, title:string) => p.getByRole('button',{name:title,exact:true});
const link = (p:Page, path:string) => p.locator('a[href="'+path+'"]').first();
const money = async (el:Locator, value:number) =>
  expect.poll(async()=>parseMoney(await el.innerText())).toBe(value);

async function login(p:Page) {
  await p.goto('/');
  await p.getByLabel('ФИО').fill(name);
  await p.getByLabel('Группа').fill(group);
  await button(p,'Войти в магазин').click();
  await expect(p.locator('.product-card').first()).toBeVisible();
}

async function reset(p:Page) {
  await link(p,'/profile').click();
  await button(p,'Сбросить пространство').click();
  const done = p.waitForResponse(r=>r.url().endsWith('/workspace/reset') && r.request().method()==='POST');
  await button(p,'Да, сбросить пространство').click();
  expect((await done).ok()).toBeTruthy();
  await p.goto('/');
  await expect(p.locator('.product-card').first()).toBeVisible();
}

test.beforeEach(async ({page},info)=>{
  if(!name.trim() || !group.trim()) throw Error('Задайте STUDENT_NAME и STUDENT_GROUP');
  const changes = /^T0[3-6]/.test(info.title);
  if(changes && process.env.LAB5_RESET !== 'YES')
    throw Error('T03–T06 удаляют заказы и корзину. Сначала сохраните ЛР4 и разрешите сброс.');
  await login(page);
  if(changes) await reset(page);
});

// Данные берём из полного каталога до поиска. Никаких постоянных ID.
async function catalog(p:Page):Promise<Product[]> {
  const cards = p.locator('.product-card');
  await expect(cards.first()).toBeVisible();
  const products:Product[] = [];
  for(const card of await cards.all()) {
    const href = await card.locator('a[href^="/products/"]').first().getAttribute('href');
    const title = await card.getByRole('button').getAttribute('aria-label');
    if(!href || !title) throw Error('У карточки отсутствует ссылка или название');
    products.push({id:href.split('/').pop()!, name:title.replace(/^В корзину:\s*/, ''),
      price:parseMoney(await card.locator('.product-bottom').innerText())});
  }
  return products;
}
function find(items:Product[], pattern:RegExp) {
  const matched = items.filter(i=>pattern.test(i.name));
  expect(matched,'Выбор товара '+pattern).toHaveLength(1);
  return matched[0];
}

async function summary(p:Page, price:number, promo:boolean) {
  const expected = totals(price,promo);
  console.log('Ожидаемые суммы, коп.',expected);
  const rows = p.locator('.totals dd');
  await expect(rows).toHaveCount(4);
  await expect.poll(async()=> (await rows.allInnerTexts()).map(parseMoney))
    .toEqual(Object.values(expected));
  console.log('Проверено в интерфейсе, коп.',(await rows.allInnerTexts()).map(parseMoney));
}
async function cart(p:Page, items:Product[], promo=false) {
  await expect(p.locator('.cart-item')).toHaveCount(items.length);
  for(const item of items) {
    const row = p.locator('.cart-item').filter({has:p.locator('a[href="/products/'+item.id+'"]')});
    await expect(row).toContainText(item.name);
    await expect(row.locator('input[name=quantity]')).toHaveValue('1');
    await money(row.locator('strong').last(),item.price);
    await money(row,item.price);
  }
  await summary(p,items.reduce((s,t)=>s+t.price,0),promo);
}
async function add(p:Page,item:Product) {
  const added = p.waitForResponse(r=>r.url().endsWith('/cart/items') && r.request().method()==='POST');
  await button(p,'В корзину: '+item.name).click();
  expect((await added).ok()).toBeTruthy();
  await link(p,'/cart').click();
}
async function apply(p:Page) {
  await p.getByPlaceholder('Введите промокод').fill(code);
  const result = p.waitForResponse(r=>r.url().endsWith('/cart/promo') && r.request().method()==='POST');
  await button(p,'Применить').click();
  const response = await result;
  console.log('Применение кода, HTTP',response.status());
  return response;
}

test('T01 Вход, проверка профиля и выход',async({page:p})=>{
  await link(p,'/profile').click();
  await expect(p.locator('.profile')).toContainText(name);
  await expect(p.locator('.profile')).toContainText(group);
  await button(p,'Выйти').click();
  await expect(button(p,'Войти в магазин')).toBeVisible();
  await expect(p.getByLabel('ФИО')).toBeEditable();
});

test('T02 Поиск «ушн» возвращает точный набор ID',async({page:p})=>{
  const all = await catalog(p);
  const expected = all.filter(t=>t.name.toLowerCase().includes('ушн')).map(t=>t.id).sort();
  expect(expected.length).toBeGreaterThan(0);
  await p.getByPlaceholder('Найти товар').fill('ушн');
  await button(p,'Найти').click();
  // При фильтрации карточки исчезают. Читаем все ID за один проход по DOM.
  await expect.poll(() => p.locator('.product-card').evaluateAll(cards =>
    cards.map(card => card.querySelector('a[href^="/products/"]')
      ?.getAttribute('href')?.split('/').pop() ?? '').sort()
  ), {timeout: 15000}).toEqual(expected);
});

test('T03 STUDENT10 ниже порога не уменьшает сумму',async({page:p})=>{
  const pair = find(await catalog(p),/наушник/i);
  await add(p,pair);
  await test.step('Одна пара дешевле 2000 рублей',async()=>{
    expect(pair.price).toBeLessThan(200000);
    await cart(p,[pair]);
  });
  await test.step('После STUDENT10 скидка равна нулю',async()=>{
    const response = await apply(p);
    expect([200,400,409,422]).toContain(response.status());
    await cart(p,[pair],true);
    await p.reload();
    await cart(p,[pair],true);
  });
});

async function historyIds(p:Page) {
  await link(p,'/orders').click();
  await expect(p.locator('.order-row').first().or(p.getByText('Заказов пока нет'))).toBeVisible();
  return (await p.locator('.order-row').evaluateAll(rows=>rows.map(r=>r.getAttribute('href')))).sort();
}

test('T04 Дробное количество 1,5 отклоняется без изменения данных',async({page:p})=>{
  const pair = find(await catalog(p),/наушник/i);
  await add(p,pair);
  await cart(p,[pair]);
  const before = await historyIds(p);
  await link(p,'/cart').click();
  const qty = p.locator('input[name=quantity]');
  let patches = 0;
  p.on('request',r=>{if(r.method()==='PATCH' && r.url().includes(api+'/cart/items/')) patches++});
  await qty.fill('1.5');
  await button(p,'Обновить').click();
  expect(await qty.evaluate((e:HTMLInputElement)=>e.validity.stepMismatch)).toBe(true);
  expect(patches,'Форма должна остановить запрос').toBe(0);
  await p.reload();
  await cart(p,[pair]);
  expect(await historyIds(p)).toEqual(before);
});

async function purchase(p:Page) {
  const all = await catalog(p);
  const pair = find(all,/наушник/i);
  const pen = find(all,/(^|\s)ручка(\s|$)/i);
  const items = [pair,pen];
  const subtotal = pair.price+pen.price;
  await add(p,pair);
  await cart(p,[pair]);
  await p.goto('/');
  await add(p,pen);
  await test.step('После добавления ручки достигнут порог скидки',async()=>{
    expect(subtotal).toBeGreaterThanOrEqual(200000);
    await cart(p,items);
  });
  await test.step('STUDENT10 уменьшает сумму товаров на 10%',async()=>{
    expect((await apply(p)).ok()).toBeTruthy();
    await cart(p,items,true);
    await p.reload();
    await cart(p,items,true);
  });
  await p.getByLabel('Имя получателя').fill('Учебный покупатель');
  await p.getByLabel('Адрес доставки').fill('Москва, Учебная улица, дом 4');
  const created = p.waitForResponse(r=>r.request().method()==='POST' && r.url().endsWith('/orders'));
  await button(p,'Оформить заказ').click();
  const response = await created;
  expect(response.ok()).toBeTruthy();
  const order = await response.json();
  expect(order.id).toBeTruthy();
  const path = '/orders/'+order.id;
  await expect(p).toHaveURL(url=>url.pathname===path);
  return {path,items,subtotal};
}

async function details(p:Page, order:Awaited<ReturnType<typeof purchase>>) {
  await expect(p).toHaveURL(url=>url.pathname===order.path);
  await expect(p.locator('.order-item')).toHaveCount(2);
  for(const item of order.items) {
    const row = p.locator('.order-item').filter({hasText:item.name});
    await expect(row.locator('p')).toContainText(/^1\s*шт\./);
    await money(row.locator('p'),item.price);
    await money(row.locator('strong').last(),item.price);
  }
  await summary(p,order.subtotal,true);
}
test('T05 Покупка наушников и ручки с промокодом',async({page:p})=>{
  const order = await purchase(p);
  await details(p,order);
  await link(p,'/cart').click();
  await expect(p.getByText('В корзине пока пусто')).toBeVisible();
});
test('T06 Итог в истории совпадает с деталями, доставка рассчитана верно',async({page:p})=>{
  const order = await purchase(p);
  await details(p,order);
  const expected = totals(order.subtotal,true);
  expect(await historyIds(p)).toContain(order.path);
  const row = link(p,order.path);
  await money(row.locator('strong'),expected.total);
  await row.click();
  await details(p,order);
  await money(p.locator('.totals dd').nth(2),expected.delivery);
});

