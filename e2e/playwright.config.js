const { defineConfig } = require('@playwright/test')

module.exports = defineConfig({
  testDir: './tests',
  workers: 1,
  retries: 0,
  timeout: 90000,
  expect: { timeout: 12000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  webServer: {
    command: 'node server.cjs',
    url: 'http://127.0.0.1:3000/players/count',
    reuseExistingServer: false,
    timeout: 30000
  }
})
