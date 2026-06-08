export const authMessages = {
  'auth.backToSite': 'Сайт',
  'auth.accessEyebrow': 'Доступ к strategy workspace',
  'auth.heroTitle': 'Войдите в центр управления стратегиями.',
  'auth.heroCopy':
    'Перенесите логику стратегии в Stratix, просканируйте параметры, запускайте только проверенных ботов и держите каждый кандидат привязанным к health, regime и execution evidence.',
  'auth.signal.landscape.title': 'Карта параметров',
  'auth.signal.landscape.copy': 'Сканируйте широкие диапазоны и держите всю поверхность перед глазами.',
  'auth.signal.reports.title': 'Отчеты валидации',
  'auth.signal.reports.copy': 'Проверяйте robustness, режимы рынка и replay status.',
  'auth.signal.bots.title': 'Контроль ботов',
  'auth.signal.bots.copy': 'Запускайте paper/live ботов только после валидации.',
  'auth.signIn': 'Войти',
  'auth.register': 'Регистрация',
  'auth.createAccountTitle': 'Создать исследовательский аккаунт',
  'auth.bootstrap.title': 'Создать Super Admin',
  'auth.bootstrap.copy':
    'Используй одноразовый серверный bootstrap-токен, чтобы создать первого владельца workspace. После появления Super Admin этот сценарий автоматически закрывается.',
  'auth.bootstrap.token': 'Bootstrap-токен',
  'auth.bootstrap.create': 'Создать Super Admin',
  'auth.bootstrap.checking': 'Проверяем bootstrap-состояние сервера...',
  'auth.bootstrap.completed': 'Первичная настройка уже завершена. Войди через существующий admin-аккаунт.',
  'auth.bootstrap.tokenMissing':
    'Bootstrap ждёт PINE_BOOTSTRAP_ADMIN_TOKEN на сервере. Задай его в env и перезапусти API.',
  'auth.bootstrap.emailRestricted':
    'Bootstrap активен и ограничен email владельца, который задан на сервере.',
  'auth.bootstrap.ready': 'Bootstrap активен. Используй серверный токен, чтобы создать первого владельца.',
  'auth.welcomeTitle': 'С возвращением',
  'auth.createAccountCopy': 'Настройте доступ к workspace полного жизненного цикла стратегии.',
  'auth.welcomeCopy':
    'Продолжайте работу со сканами, отчетами, ботами, библиотекой стратегий и runtime diagnostics.',
  'auth.displayName': 'Имя',
  'auth.email': 'Email',
  'auth.password': 'Пароль',
  'auth.pleaseWait': 'Подождите...',
  'auth.createAccount': 'Создать аккаунт',
  'auth.openWorkspace': 'Открыть workspace',
  'auth.validationNote':
    'Stratix сохраняет независимость валидации: Pine-style support является первым входным форматом, а runtime рассчитан на scan, verify, bot и rescan workflows.',
} as const
