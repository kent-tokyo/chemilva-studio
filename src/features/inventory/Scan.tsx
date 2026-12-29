// Reads a container code with the camera. Typing the number always works without it.
import { Camera } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

export function Scan({ onRead }: { onRead: (code: string) => void }) {
  const { t } = useTranslation()
  const [active, setActive] = useState(false)
  const [refused, setRefused] = useState(false)
  const video = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    if (!active) return
    let stream: MediaStream | undefined
    let timer: number | undefined
    let stopped = false
    const start = async () => {
      try {
        // Loaded when the camera is first used.
        const zxing = await import('@zxing/library')
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        const element = video.current
        if (stopped || !element) return stream.getTracks().forEach((track) => track.stop())
        element.srcObject = stream
        await element.play()
        const reader = new zxing.MultiFormatReader()
        const canvas = document.createElement('canvas')
        const context = canvas.getContext('2d', { willReadFrequently: true })!
        const look = () => {
          const { videoWidth: width, videoHeight: height } = element
          if (width > 0) {
            canvas.width = width
            canvas.height = height
            context.drawImage(element, 0, 0)
            const pixels = context.getImageData(0, 0, width, height).data
            const grey = new Uint8ClampedArray(width * height)
            for (let i = 0; i < grey.length; i += 1) grey[i] = (pixels[i * 4]! + pixels[i * 4 + 1]! * 2 + pixels[i * 4 + 2]!) / 4
            try {
              const found = reader.decode(new zxing.BinaryBitmap(new zxing.HybridBinarizer(new zxing.RGBLuminanceSource(grey, width, height))))
              setActive(false)
              onRead(found.getText())
              return
            } catch {
              // No code in this frame.
            }
          }
          timer = window.setTimeout(look, 250)
        }
        look()
      } catch {
        setRefused(true)
        setActive(false)
      }
    }
    void start()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [active, onRead])

  return (
    <div className="grid justify-items-start gap-2">
      <Button
        variant="outline"
        onClick={() => {
          setRefused(false)
          setActive(!active)
        }}
      >
        <Camera aria-hidden />
        {t(active ? 'inventory.stopCamera' : 'inventory.scan')}
      </Button>
      {active && <video ref={video} className="max-h-64 w-full max-w-sm rounded-lg border" muted playsInline aria-label={t('inventory.camera')} />}
      {refused && <p role="status">{t('inventory.noCamera')}</p>}
    </div>
  )
}
