import { Copy, MessageCircle, QrCode } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { useMemo, useState } from 'react';

import { Button, Modal, toast } from './ui';

export function QrSvg({ text }: { text: string }) {
  const svg = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  }, [text]);
  // Generated here from our own link, not from user input rendered as HTML.
  return <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** A link to send members, with the quickest ways to share it at a gym: copy, WhatsApp and a QR code. */
export function ShareLink({ url, title, message }: { url: string; title: string; message: string }) {
  const [qr, setQr] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copied');
    } catch {
      toast('Couldn’t copy. Select the link and copy it.');
    }
  };
  return (
    <div className="stack tight">
      <div className="input tabular" style={{ display: 'flex', alignItems: 'center', userSelect: 'all', overflowWrap: 'anywhere' }}>
        {url}
      </div>
      <div className="row wrap">
        <Button size="sm" icon={Copy} onClick={copy}>
          Copy link
        </Button>
        <Button size="sm" variant="secondary" icon={MessageCircle} onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`${message} ${url}`)}`, '_blank', 'noopener')}>
          WhatsApp
        </Button>
        <Button size="sm" variant="secondary" icon={QrCode} onClick={() => setQr(true)}>
          QR code
        </Button>
      </div>
      <Modal open={qr} title={title} onClose={() => setQr(false)}>
        <div className="stack" style={{ alignItems: 'center', textAlign: 'center' }}>
          <div style={{ width: 'min(100%, 320px)' }}>
            <QrSvg text={url} />
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            Members scan this with their phone camera to join. Print it for the front desk.
          </p>
          <Button variant="secondary" onClick={() => window.print()}>
            Print
          </Button>
        </div>
      </Modal>
    </div>
  );
}
