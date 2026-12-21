# Лабораторная работа № 6. Вариант 4

Дементьев Иван Сергеевич · БАС2302

[Отдельный отчёт по работе](./report.pdf)

## Запуски GitHub Actions

| Этап | Коммит | GitHub Actions | collect | e2e |
| --- | --- | --- | --- | --- |
| А. Исходный запуск | d2819cf | [№ 1](https://github.com/divanmax/testing-lab6/actions/runs/50832041977) | success | success |
| Б. Учебная ошибка | 3aedbb4 | [№ 2](https://github.com/divanmax/testing-lab6/actions/runs/50833712066) | success | failure |
| В. Исправление | 9a19f21 | [№ 4](https://github.com/divanmax/testing-lab6/actions/runs/50836264206) | success | success |

В Б границу T03 уменьшили с 200000 до 199999 копеек, и цена 199999 перестала удовлетворять строгому сравнению. В [промежуточном запуске № 3](https://github.com/divanmax/testing-lab6/actions/runs/50834852536) (258c0ac) восстановили порог, но T02 дважды превысил время ожидания. В В тест поиска считывает ID за один проход по DOM и повторяет сравнение до 15 секунд, все шесть тестов прошли.

## Локальный запуск

Node.js 24, Playwright 1.66.1, Chromium. В PowerShell из корня проекта выполните команды установки и сбора списка.

~~~powershell
npm ci
npx playwright install chromium
npx playwright test --project=chromium --list
~~~

Задайте STUDENT_NAME и STUDENT_GROUP в окружении. Для T03–T06 требуется LAB5_RESET. Эти тесты очищают корзину и историю заказов учебного магазина. Сохраните нужные данные до разрешения сброса. Не запускайте полный набор одновременно с CI.

~~~powershell
npx playwright test --project=chromium
npx playwright show-report
~~~

Локальные результаты находятся в playwright-report/ и junit.xml. При падении Playwright сохраняет снимок, видео и трассировку в test-results/.

## GitHub Actions

[Workflow](.github/workflows/playwright.yml) запускается при push в main. Обе задачи используют mcr.microsoft.com/playwright:v1.66.1-noble. Данные для входа передаются через одноимённые секреты GitHub Actions, разрешение сброса задаётся в workflow.

1. **collect** проверяет список T01–T06. В разделе Summary → Artifacts доступен tests-list с файлом tests-list.txt в течение семи дней.
2. **e2e** после успешного collect запускает Chromium в один поток. Результаты и суммы смотрите в e2e → Playwright. В T03 скидка равна нулю, в T05 она составляет 210 руб.
