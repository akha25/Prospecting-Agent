import { copyFile, cp, mkdir, readFile } from 'node:fs/promises'

await mkdir('public-dist/downloads', { recursive: true })
await copyFile('index.html', 'public-dist/index.html')
await cp('extension', 'public-dist/extension', { recursive: true })
await copyFile('privacy.html', 'public-dist/privacy.html')
await copyFile('releases/prospectx-chrome-0.2.0.zip', 'public-dist/downloads/prospectx-chrome-0.2.0.zip')
const standalone = JSON.parse(await readFile('chrome-extension-standalone/manifest.json', 'utf8'))
await copyFile('releases/prospectx-standalone-' + standalone.version + '.zip', 'public-dist/downloads/prospectx-standalone.zip')
await mkdir('public-dist/demo', { recursive: true })
await copyFile('frontend/dist-demo/demo.html', 'public-dist/demo/index.html')
await cp('frontend/dist-demo/assets', 'public-dist/demo/assets', { recursive: true })
