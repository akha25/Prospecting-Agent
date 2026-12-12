import { copyFile, cp, mkdir } from 'node:fs/promises'

await mkdir('public-dist/downloads', { recursive: true })
await copyFile('index.html', 'public-dist/index.html')
await cp('extension', 'public-dist/extension', { recursive: true })
await copyFile('privacy.html', 'public-dist/privacy.html')
await copyFile('releases/prospectx-chrome-0.2.0.zip', 'public-dist/downloads/prospectx-chrome-0.2.0.zip')
