import { Upload } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';

import { uploadLogo } from '../lib/data';
import { prepareLogo, type Prepared } from '../lib/logo';
import { Button, Modal, SwitchRow, toast } from './ui';

const CHECKER: React.CSSProperties = {
  backgroundColor: '#ffffff',
  backgroundImage: 'linear-gradient(45deg,#d9d9de 25%,transparent 25%),linear-gradient(-45deg,#d9d9de 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#d9d9de 75%),linear-gradient(-45deg,transparent 75%,#d9d9de 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0,0 8px,8px -8px,-8px 0',
};

function Frame({ src, label, dark }: { src: string | null; label: string; dark?: boolean }) {
  return (
    <figure style={{ margin: 0, flex: '1 1 180px' }}>
      <div style={{ ...(dark ? { background: '#000' } : CHECKER), aspectRatio: '1', borderRadius: 14, display: 'grid', placeItems: 'center', padding: 16, border: '1px solid var(--line)' }}>
        {src ? <img src={src} alt={label} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} /> : <span className="spinner" />}
      </div>
      <figcaption className="tiny muted" style={{ marginTop: 6, textAlign: 'center' }}>
        {label}
      </figcaption>
    </figure>
  );
}

const NOTE: Record<Prepared['method'], string> = {
  colour: 'The plain background was removed.',
  ai: 'The background was removed with AI, on this device.',
  kept: 'Kept as it is.',
};

/**
 * Choosing a logo: the background comes off automatically (on this device), with the result shown on a
 * light and a dark background before anything is uploaded.
 */
export function LogoPicker({ gymId, onUploaded }: { gymId: string; onUploaded: (url: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [original, setOriginal] = useState<string | null>(null);
  const [remove, setRemove] = useState(true);
  const [result, setResult] = useState<Prepared | null>(null);
  const [working, setWorking] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!file) return;
    let live = true;
    setResult(null);
    setError(null);
    setWorking(true);
    prepareLogo(file, remove, (f) => live && setProgress(f))
      .then((r) => live && setResult(r))
      .catch((e) => live && setError(e instanceof Error ? `Couldn’t remove the background: ${e.message}` : 'Couldn’t remove the background.'))
      .finally(() => {
        if (live) {
          setWorking(false);
          setProgress(null);
        }
      });
    return () => {
      live = false;
    };
  }, [file, remove]);

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 8_000_000) return toast('Use an image under 8 MB.');
    setFile(f);
    setRemove(true);
    setOriginal(URL.createObjectURL(f));
  };
  const close = () => {
    setFile(null);
    setResult(null);
    setOriginal(null);
  };
  const use = async () => {
    if (!result) return;
    if (result.blob.size > 1_000_000) return toast('That logo is still over 1 MB. Try a smaller image.');
    setUploading(true);
    try {
      onUploaded(await uploadLogo(gymId, result.blob));
      toast('Logo ready. Save to show it to members.');
      close();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Couldn’t upload the logo.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <Button size="sm" variant="secondary" icon={Upload} onClick={() => input.current?.click()}>
        Upload logo
      </Button>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={pick} className="sr-only" aria-label="Choose a logo" />
      <Modal open={file != null} title="Your logo" onClose={close} wide>
        <div className="stack">
          <div className="row wrap" style={{ alignItems: 'stretch' }}>
            <Frame src={original} label="Original" />
            <Frame src={working ? null : (result?.url ?? null)} label="On a light background" />
            <Frame src={working ? null : (result?.url ?? null)} label="On a dark background" dark />
          </div>
          {file?.type !== 'image/svg+xml' && <SwitchRow title="Remove the background" detail="Done on this device; your image isn’t sent anywhere until you upload it." checked={remove} onChange={setRemove} disabled={working} />}
          <p className="small muted" style={{ margin: 0 }} aria-live="polite">
            {working
              ? progress != null
                ? `Getting the background remover ready (first time only)… ${Math.round(progress * 100)}%`
                : 'Removing the background…'
              : error ?? (result ? NOTE[result.method] : '')}
          </p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button onClick={use} loading={uploading} disabled={!result || working}>
              Use this logo
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
