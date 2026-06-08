export const authMessages = {
  'auth.backToSite': 'Site',
  'auth.accessEyebrow': 'Strategy workspace access',
  'auth.heroTitle': 'Enter the strategy control room.',
  'auth.heroCopy':
    'Bring strategy logic into Stratix, scan the landscape, launch verified bots, and keep every running candidate tied to health, regime, and execution evidence.',
  'auth.signal.landscape.title': 'Parameter landscape',
  'auth.signal.landscape.copy': 'Scan wide ranges and keep the surface visible.',
  'auth.signal.reports.title': 'Validation reports',
  'auth.signal.reports.copy': 'Review robustness, regimes, and replay status.',
  'auth.signal.bots.title': 'Bot control',
  'auth.signal.bots.copy': 'Launch paper/live bots only after validation.',
  'auth.signIn': 'Sign in',
  'auth.register': 'Register',
  'auth.createAccountTitle': 'Create research account',
  'auth.bootstrap.title': 'Create Super Admin',
  'auth.bootstrap.copy':
    'Use the one-time server bootstrap token to create the first workspace owner. This flow closes automatically after a Super Admin exists.',
  'auth.bootstrap.token': 'Bootstrap token',
  'auth.bootstrap.create': 'Create Super Admin',
  'auth.bootstrap.checking': 'Checking server bootstrap state...',
  'auth.bootstrap.completed': 'Setup is already complete. Sign in with an existing admin account.',
  'auth.bootstrap.tokenMissing':
    'Bootstrap is waiting for PINE_BOOTSTRAP_ADMIN_TOKEN on the server. Set it in env and restart the API.',
  'auth.bootstrap.emailRestricted':
    'Bootstrap is active and restricted to the owner email configured on the server.',
  'auth.bootstrap.ready': 'Bootstrap is active. Use the server token to create the first owner account.',
  'auth.welcomeTitle': 'Welcome back',
  'auth.createAccountCopy': 'Set up access to the Stratix strategy lifecycle workspace.',
  'auth.welcomeCopy':
    'Continue into scans, reports, bot operations, strategy library, and runtime diagnostics.',
  'auth.displayName': 'Display name',
  'auth.email': 'Email',
  'auth.password': 'Password',
  'auth.pleaseWait': 'Please wait...',
  'auth.createAccount': 'Create account',
  'auth.openWorkspace': 'Open workspace',
  'auth.validationNote':
    'Stratix keeps validation independent: Pine-style support is the first input format, while the runtime is designed for scan, verify, bot, and rescan workflows.',
} as const
