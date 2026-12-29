import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useModal } from '../_components/useModal';

const outputSize = 256;
const arrowMovement = {
  ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05],
} as const;

type Frame = { x: number; y: number; zoom: number };
type Drag = { pointerId: number; x: number; y: number; width: number; frame: Frame };

function cropSize(image: ImageBitmap, frame: Frame) {
  return Math.min(image.width, image.height) * 100 / frame.zoom;
}

function positionPhoto(image: ImageBitmap, frame: Frame, dx: number, dy: number): Frame {
  const size = cropSize(image, frame);
  // Offsets are the fraction of the available source image outside the square.
  const shift = (position: number, movement: number, available: number) => available > 0
    ? Math.max(0, Math.min(1, position - movement * size / available)) : position;
  return { ...frame, x: shift(frame.x, dx, image.width - size), y: shift(frame.y, dy, image.height - size) };
}

export function ProfilePhotoCrop({ file, uploadError, onUpload, onClose }: {
  file: File; uploadError: string; onUpload: (photo: Blob) => Promise<void>; onClose: () => void;
}) {
  const heading = useId();
  const instructions = useId();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);
  const [image, setImage] = useState<ImageBitmap>();
  const [frame, setFrame] = useState<Frame>({ x: 0.5, y: 0.5, zoom: 100 });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const dialog = useModal(onClose, !saving);

  useEffect(() => {
    let active = true;
    let bitmap: ImageBitmap | undefined;
    async function load() {
      try {
        const decoded = await createImageBitmap(file);
        if (active) {
          bitmap = decoded;
          setImage(decoded);
        } else decoded.close();
      } catch {
        if (active) setError('Unable to open this photo. Choose a valid JPG, PNG or WebP image.');
      }
    }
    void load();
    return () => {
      active = false;
      bitmap?.close();
    };
  }, [file]);

  useLayoutEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!image || !context) return;
    const size = cropSize(image, frame);
    context.clearRect(0, 0, outputSize, outputSize);
    context.drawImage(image, (image.width - size) * frame.x, (image.height - size) * frame.y,
      size, size, 0, 0, outputSize, outputSize);
  }, [image, frame]);

  async function upload() {
    const preview = canvas.current;
    if (!image || !preview || saving) return;
    setError('');
    setSaving(true);
    try {
      if (!preview.getContext('2d')) throw new Error('Canvas unavailable');
      const photo = await new Promise<Blob | null>(resolve => preview.toBlob(resolve, 'image/png'));
      if (!photo) throw new Error('Photo encoding failed');
      await onUpload(photo);
    } catch {
      setError('Unable to prepare this photo. Try again or choose another image.');
    } finally {
      setSaving(false);
    }
  }

  return <dialog {...dialog} className="modal-card photo-crop-dialog" aria-labelledby={heading} aria-describedby={instructions}>
    <h2 id={heading}>Crop profile photo</h2>
    <p className="modal-intro" id={instructions}>Drag the photo or use the arrow keys to position it in the square. Zoom in to get closer.</p>
    <div className="photo-crop-controls">
      <canvas ref={canvas} width={outputSize} height={outputSize} className="photo-crop-preview" tabIndex={0}
        aria-label="Photo crop preview" aria-describedby={instructions} data-initial-focus
        onPointerDown={event => {
          if (!image || saving || event.button !== 0 || drag.current) return;
          const width = event.currentTarget.getBoundingClientRect().width;
          if (!width) return;
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, width, frame };
        }}
        onPointerMove={event => {
          const start = drag.current;
          if (!image || saving || start?.pointerId !== event.pointerId) return;
          setFrame(positionPhoto(image, start.frame, (event.clientX - start.x) / start.width, (event.clientY - start.y) / start.width));
        }}
        onLostPointerCapture={() => { drag.current = null; }}
        onKeyDown={event => {
          const movement = arrowMovement[event.key as keyof typeof arrowMovement];
          if (!image || saving || !movement) return;
          event.preventDefault();
          setFrame(current => positionPhoto(image, current, movement[0], movement[1]));
        }} />
      {!image && !error && <p role="status">Opening photo…</p>}
      <label className="photo-crop-zoom">
        <span>Zoom <span aria-hidden="true">{frame.zoom}%</span></span>
        <input type="range" min={100} max={300} value={frame.zoom} aria-valuetext={`${frame.zoom}%`} disabled={!image || saving}
          onChange={event => setFrame({ ...frame, zoom: event.currentTarget.valueAsNumber })} />
      </label>
      {(error || uploadError) && <p role="alert">{error || uploadError}</p>}
      <div className="settings-actions">
        <button className="button secondary" type="button" onClick={onClose} disabled={saving}>Cancel</button>
        <button className="button primary" type="button" disabled={!image || saving} onClick={() => void upload()}>
          {saving ? 'Uploading…' : 'Upload photo'}
        </button>
      </div>
    </div>
  </dialog>;
}
