import type { LocalVideoTrack } from 'livekit-client'
import { findPortalCameraBackground, isSafePortalAssetUrl, portalAssetBlobUrl } from './portal'

export async function pictureBackground(file: File) {
  const picture = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const width = Math.min(1920, picture.width, Math.round((picture.height * 16) / 9))
    canvas.width = width
    canvas.height = Math.max(1, Math.round((width * 9) / 16))
    const fit = Math.max(canvas.width / picture.width, canvas.height / picture.height)
    const w = picture.width * fit
    const h = picture.height * fit
    canvas.getContext('2d')!.drawImage(picture, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h)
    return canvas.toDataURL('image/jpeg', 0.9)
  } finally {
    picture.close()
  }
}

export async function setCameraBackground(track: LocalVideoTrack, choice: string) {
  const current = track.getProcessor()
  if (!choice) {
    if (current) await track.stopProcessor()
    return
  }
  let resolvedChoice = choice
  if (choice.startsWith('portal:')) {
    const raw = choice.slice('portal:'.length)
    const assetUrl = isSafePortalAssetUrl(raw) ? raw : findPortalCameraBackground(raw)?.assetUrl
    const blobUrl = assetUrl ? await portalAssetBlobUrl(assetUrl) : null
    if (!blobUrl) {
      if (current) await track.stopProcessor()
      return
    }
    resolvedChoice = blobUrl
  }
  const { BackgroundProcessor, BackgroundProcessorWrapper } = await import('@livekit/track-processors')
  const mode =
    resolvedChoice === 'blur'
      ? { mode: 'background-blur' as const, blurRadius: 16 }
      : { mode: 'virtual-background' as const, imagePath: resolvedChoice }
  if (current instanceof BackgroundProcessorWrapper) return current.switchTo(mode)

  const assets = new URL('./camera', document.baseURI).href
  const processor = BackgroundProcessor({
    ...mode,
    temporalSmoothing: true,
    assetPaths: { tasksVisionFileSet: assets, modelAssetPath: assets + '/selfie_segmenter.tflite' },
  })
  await track.setProcessor(processor)
}
