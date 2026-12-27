# Chrome Web Store and Firefox Add-ons listings

Use the [release workflow](docs/releases.md) for package changes. The public [Chrome](https://chromewebstore.google.com/detail/plclpmphdjmdgmdpfkcmdkmohgpfecip) and [Firefox](https://addons.mozilla.org/ru/firefox/addon/vkaudiopad/) listings can differ from the drafts below until store review and publication. The dashboard copy is in Russian, the language of the player.

## Package metadata

Set `name` and `description` in `chromeValues` and `firefoxValues` in [public/manifest.js](public/manifest.js). The Chrome title and the Firefox summary highlight free access. Keep “без рекламы” in both titles. Preview the generated fields with `node public/manifest.js chrome` or `node public/manifest.js firefox`. The [metadata tests](scripts/manifest-metadata.test.ts) check both outputs. Ship package changes through the release workflow with a higher version.

| Package | Name | Short description |
|---|---|---|
| Chrome | [Up to 75 characters](https://developer.chrome.com/docs/extensions/reference/manifest/name) | [Up to 132 characters](https://developer.chrome.com/docs/extensions/reference/manifest/description) |
| [Firefox](https://github.com/mozilla/addons-linter/blob/7dcfe08d9107c0c4dcfa4cabe300c9eada0962de/src/schema/updates/manifest.json#L139-L145) | 2–45 characters | Up to 250 characters |

The drafts below target the release with [system media controls](docs/ai/state-and-messages.md#media-session) and the [catalog optimizations](docs/ai/evidence/rendering.md#queue-size-and-retained-page-data-december-27-2026). For 3.4.3 keep the published package metadata, omit the speed and memory section and replace both paragraphs about media keys and the system panel with the following text.

> Горячие клавиши позволяют ставить музыку на паузу, возобновлять воспроизведение и переключать треки, не открывая плеер.

The [Chrome comparison](docs/ai/evidence/rendering.md#separate-site-comparison) used five pairs of Home reloads per metric. The first playable control appeared after 655.7 vs 2,517.9 ms. Tab renderer RSS was 235.1 vs 982.0 MiB. Keep the browser and scope in both listings. The results do not measure Firefox, time to audible playback, background playback or whole-browser memory. The [MIT license](LICENSE) applies to the player code. VK determines track availability, and stations control their own broadcasts.

## Chrome Web Store

Paste the plain text below into the detailed description field. Keep Russian as the primary language. For a new language, [localize the package and listing](https://developer.chrome.com/docs/webstore/cws-dashboard-listing) together.

```text
VK Audiopad — плеер для Google Chrome с бесплатным доступом ко всему каталогу VK Музыки. Между треками нет рекламных пауз. Плеер не ограничивает время прослушивания и количество переключений.

Фоновое воспроизведение
Окно плеера и вкладку ВКонтакте можно закрыть. Музыка продолжит играть, а браузеру не придётся держать в памяти страницу VK и интерфейс плеера.

Скорость и память
В нашем тесте в Chrome после перезагрузки «Главной» кнопка воспроизведения становилась доступна в 3,8 раза быстрее, чем на сайте VK Музыки. Процесс отрисовки вкладки занимал на 76% меньше оперативной памяти.
Как измеряли — https://audiopad.ru/#performance

Управление музыкой
Пауза, возобновление воспроизведения и переключение треков доступны без открытия плеера. Поддерживаются медиаклавиши и настраиваемые горячие клавиши.

Системная панель показывает название трека, исполнителя, обложку и прогресс воспроизведения. С неё можно переключать и перематывать треки. Набор кнопок зависит от браузера и системы.

Возможности плеера
• Поиск треков, альбомов и плейлистов ВКонтакте.
• Личная коллекция, страницы исполнителей, новинки и подборки редакции.
• VK Микс, похожие треки, миксы по песне или исполнителю и радио.
• Изменение порядка треков и сохранение очереди как нового плейлиста.
• Создание и редактирование плейлистов ВКонтакте.
• 10-полосный эквалайзер с 12 готовыми пресетами и возможностью сохранить свои настройки.
• Тексты песен, если они доступны в VK Музыке.
• Светлая, тёмная и системная темы.

Как начать
Войдите на vk.ru в том же профиле Chrome, где установлено расширение. В меню «Расширения» закрепите VK Audiopad на панели инструментов и откройте раздел «Моя музыка» в плеере.

Доступ к vk.ru нужен для загрузки вашей музыки и работы с плейлистами. Вводить пароль в расширении не нужно.

Открытый исходный код
Код плеера доступен на GitHub под лицензией MIT. Можно проверить, какие данные запрашивает расширение, или предложить изменения.
https://github.com/vissh/vkui-audiopad

VK Audiopad — независимое расширение. Доступность отдельных записей определяет ВКонтакте. В эфире радиостанций может звучать реклама.

Поддержка
https://vk.me/vkaudiopad
```

**Category.** Entertainment covers music in the [category guide](https://developer.chrome.com/docs/webstore/best-practices). The current listing uses Social Networking. Evaluate a category change separately from the description.

**Single purpose.** Play music from the user's VK account in a browser player that continues playing when its popup closes.

**Contact.** Keep the publisher contact current in the dashboard. Check the [homepage](https://audiopad.ru/) and [support link](https://vk.me/vkaudiopad) before submitting. Verify public distribution in the intended regions.

## Firefox Add-ons

Edit the Russian listing separately in Developer Hub. Use the Firefox package description for the [summary](https://extensionworkshop.com/documentation/develop/create-an-appealing-listing/). If the form applies a [combined 70-character limit](https://github.com/mozilla/addons-server/blob/bdb798114c43f4a531e8abcf6c29d0b5c7fa28a8/src/olympia/devhub/forms.py#L1276-L1345) to the name and summary, use “Весь каталог бесплатно” for the Russian summary. The full description supports Markdown.

For 3.4.3, use this summary if the dashboard accepts the longer format.

> Бесплатный доступ ко всему каталогу музыки ВКонтакте без ограничений по времени. Фоновое воспроизведение без открытой вкладки VK, горячие клавиши, 10-полосный эквалайзер, плейлисты, радио и тексты песен

Use the following Markdown for the detailed description once both changes ship.

```markdown
**VK Audiopad** — музыкальный плеер для Firefox. Весь каталог VK Музыки доступен бесплатно, без рекламных пауз между треками и без ограничений по времени прослушивания.

**Работа в фоне**

Для прослушивания музыки не нужна открытая вкладка ВКонтакте. При закрытии окна плеера Firefox выгружает его интерфейс, а музыка продолжает играть. Очередь и настройки сохраняются.

**Скорость и память**

В [нашем тесте в Chrome](https://audiopad.ru/#performance) после перезагрузки «Главной» кнопка воспроизведения становилась доступна в 3,8 раза быстрее, чем на сайте VK Музыки. Процесс отрисовки вкладки занимал на 76% меньше памяти.

**Управление воспроизведением**

Медиаклавиши и горячие клавиши позволяют ставить музыку на паузу и переключать треки, не открывая плеер. Сочетания клавиш можно изменить в менеджере дополнений Firefox.

На системной панели отображаются исполнитель, название трека, обложка и прогресс воспроизведения. С панели можно ставить музыку на паузу, переключать и перематывать треки. Набор кнопок зависит от браузера и системы.

**Основные функции**

- **Каталог.** Поиск треков, альбомов и плейлистов, страницы исполнителей и ваша музыка ВКонтакте.
- **Рекомендации.** VK Микс, похожие треки, новинки и подборки редакции.
- **Плейлисты.** Создание и редактирование подборок, изменение порядка треков и сохранение очереди как плейлиста.
- **Звук.** 10-полосный эквалайзер, 12 готовых пресетов и сохранение собственных настроек.
- **Тексты песен.** Просмотр текста в плеере, если он доступен в VK Музыке.
- **Радио.** Прямой эфир и сохранение любимых станций.

**Вход в аккаунт**

Войдите на vk.ru в том же профиле Firefox, где установлено дополнение. Доступ к сайту нужен для загрузки вашей музыки и работы с плейлистами. Вводить пароль в плеере не нужно.

**Открытый исходный код**

[Исходный код плеера](https://github.com/vissh/vkui-audiopad) опубликован под лицензией MIT. Можно проверить, как дополнение работает с данными ВКонтакте, и предложить изменения.

VK Audiopad — независимое дополнение. Доступность отдельных записей определяет ВКонтакте. В эфире радиостанций может звучать реклама.

[Поддержка VK Audiopad](https://vk.me/vkaudiopad)
```

## Chrome graphics

The [gallery on GitHub](https://github.com/vissh/vkui-audiopad/tree/master/screenshots) shows the upload order and the original player captures. Use the PNGs from the Git checkout. The release ZIPs omit the gallery.

| Dashboard field | File | Size in pixels |
|---|---|---|
| Store icon | [Original icon](public/icons/icon128.png) | 128 × 128 |
| Screenshots | `screenshots/store/` in filename order | 1280 × 800 |
| Small promotional tile | `screenshots/promo/audiopad-440x280.png` | 440 × 280 |
| Marquee promotional tile | `screenshots/promo/audiopad-1400x560.png` | 1400 × 560 |

Follow the [image guidelines](https://developer.chrome.com/docs/webstore/images). Check the screenshots and small tile at half size. The same tile serves all locales. Before uploading, compare the screens with the shipping build, remove private account details and verify permission to use the artwork.

## Chrome permissions and data handling

| Chrome permission or host | Purpose |
|---|---|
| `offscreen` | Keep audio playing after the popup closes. |
| `storage` | Retain settings, queue, playback state and VK session information across extension contexts. |
| `declarativeNetRequest` | Set the Origin header on matching VK requests as specified by the [packaged rule](public/rules/vkcom.json). |
| `*://*.vk.ru/*` | Use the signed-in VK account to load music and perform requested library and playlist actions. |
| `https://*.okcdn.ru/*` (optional) | Fetch eligible VK Mix audio for equalizer processing with user consent. Declining keeps playback available without that processing. |

Before submission, reconcile the dashboard disclosures and public privacy policy with [session handling](docs/decisions/0009-session-owner.md), [storage](docs/ai/state-and-messages.md), VK requests and audio delivery. Check account identifiers, authentication data, search queries, library changes and listening activity. Verify the privacy URL and data-use certifications against the shipped behavior. Do not infer that no data leaves the browser from the absence of a developer backend.

## Revision history

- 2026-12-27 · Added the MIT source link and measured Home reload and renderer memory results for the next release.
- 2026-12-27 · Browser-specific titles, free catalog access, background playback, system controls for the next release and updated Chrome gallery order.
- 2026-12-26 · Draft for the next Chrome package and dashboard update. Revised player positioning, setup, controls and account requirements.
- 3.4.3 · Public Chrome version checked on 2026-12-26.
