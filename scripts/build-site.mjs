import { copyFile, cp, mkdir } from 'node:fs/promises'

await mkdir('public-dist', { recursive: true })
await copyFile('index.html', 'public-dist/index.html')
await cp('extension', 'public-dist/extension', { recursive: true })
await copyFile('privacy.html', 'public-dist/privacy.html')
