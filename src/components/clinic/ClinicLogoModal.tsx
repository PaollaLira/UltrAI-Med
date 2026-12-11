import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Upload,
  Trash2,
  ZoomIn,
  RotateCcw,
  Check,
  AlertCircle,
  Image as ImageIcon,
} from 'lucide-react';

interface ClinicLogoModalProps {
  isOpen: boolean;
  onClose: () => void;
  clinicName: string;
  currentLogoDataUrl: string;
  onSaveLogo: (nextLogoDataUrl: string) => Promise<void>;
}

const MAX_LOGO_CHARS = 165_000;

export const ClinicLogoModal: React.FC<ClinicLogoModalProps> = ({
  isOpen,
  onClose,
  clinicName,
  currentLogoDataUrl,
  onSaveLogo,
}) => {
  const [sourceImage, setSourceImage] = useState<string>('');
  const [zoom, setZoom] = useState<number>(1);
  const [offsetX, setOffsetX] = useState<number>(0);
  const [offsetY, setOffsetY] = useState<number>(0);
  const [bgColor, setBgColor] = useState<'#FFFFFF' | 'transparent'>('#FFFFFF');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSourceImage(currentLogoDataUrl || '');
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setBgColor('#FFFFFF');
    setErrorMsg(null);
  }, [isOpen, currentLogoDataUrl]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onerror = () => setErrorMsg('Não foi possível ler o arquivo selecionado.');
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSourceImage(reader.result);
        setZoom(1);
        setOffsetX(0);
        setOffsetY(0);
      }
    };
    reader.readAsDataURL(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const renderEditedLogoDataUrl = async (): Promise<string> => {
    if (!sourceImage) return '';
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onerror = () => reject(new Error('Formato de imagem inválido.'));
      img.onload = () => {
        const outW = 360;
        const outH = 140;
        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Não foi possível renderizar o logo.'));
          return;
        }

        if (bgColor === '#FFFFFF') {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, outW, outH);
        } else {
          ctx.clearRect(0, 0, outW, outH);
        }

        const natW = img.naturalWidth || 1;
        const natH = img.naturalHeight || 1;
        const baseScale = Math.min((outW - 16) / natW, (outH - 16) / natH);
        const drawW = natW * baseScale * zoom;
        const drawH = natH * baseScale * zoom;
        const drawX = (outW - drawW) / 2 + (offsetX / 100) * (outW * 0.5);
        const drawY = (outH - drawH) / 2 + (offsetY / 100) * (outH * 0.5);

        ctx.drawImage(img, drawX, drawY, drawW, drawH);

        let result =
          bgColor === 'transparent'
            ? canvas.toDataURL('image/png')
            : canvas.toDataURL('image/jpeg', 0.9);

        if (result.length > MAX_LOGO_CHARS) {
          // Fallback to white JPEG if PNG is too heavy for Firestore cap
          if (bgColor === 'transparent') {
            const fallbackCanvas = document.createElement('canvas');
            fallbackCanvas.width = outW;
            fallbackCanvas.height = outH;
            const fCtx = fallbackCanvas.getContext('2d');
            if (fCtx) {
              fCtx.fillStyle = '#FFFFFF';
              fCtx.fillRect(0, 0, outW, outH);
              fCtx.drawImage(canvas, 0, 0);
              result = fallbackCanvas.toDataURL('image/jpeg', 0.85);
            }
          } else {
            result = canvas.toDataURL('image/jpeg', 0.72);
          }
        }

        resolve(result);
      };
      img.src = sourceImage;
    });
  };

  const handleSave = async () => {
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const finalLogo = sourceImage ? await renderEditedLogoDataUrl() : '';
      await onSaveLogo(finalLogo);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao salvar o logo da clínica.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Editar logo da clínica"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg max-h-[90dvh] overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-teal-700 dark:text-cyan-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Editar Logo da Clínica
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Interactive Preview Box (Exact 360x140 PDF Letterhead Ratio) */}
          <div className="space-y-1.5">
            <span className="block font-semibold text-slate-700 dark:text-slate-300">
              Prévia no Cabeçalho do Laudo (PDF)
            </span>
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-3.5 flex items-center gap-3.5">
              <div
                className="w-[144px] h-[56px] rounded border border-dashed border-slate-300 overflow-hidden relative flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: bgColor === '#FFFFFF' ? '#FFFFFF' : 'transparent',
                  backgroundImage:
                    bgColor === 'transparent'
                      ? 'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)'
                      : undefined,
                  backgroundSize: bgColor === 'transparent' ? '10px 10px' : undefined,
                  backgroundPosition:
                    bgColor === 'transparent' ? '0 0, 0 5px, 5px -5px, -5px 0px' : undefined,
                }}
              >
                {sourceImage ? (
                  <img
                    src={sourceImage}
                    alt="Prévia do logo"
                    className="max-w-[92%] max-h-[88%] object-contain select-none pointer-events-none"
                    style={{
                      transform: `translate(${offsetX * 0.5}%, ${offsetY * 0.5}%) scale(${zoom})`,
                      transformOrigin: 'center center',
                    }}
                  />
                ) : (
                  <span className="text-[10px] text-slate-400 text-center px-2">
                    Sem logo
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1 border-l border-slate-200 pl-3">
                <p className="text-xs font-bold text-teal-900 truncate">
                  {clinicName || 'UltrAI Med Clínica'}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Laudo Médico de Ultrassonografia
                </p>
              </div>
            </div>
          </div>

          {/* Upload / Replace / Remove Buttons */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            onChange={handleFileChange}
            className="hidden"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 py-2 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-700"
            >
              <Upload className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400" />
              <span>{sourceImage ? 'Escolher outra imagem' : 'Enviar imagem do logo'}</span>
            </button>

            {sourceImage && (
              <button
                type="button"
                onClick={() => {
                  setSourceImage('');
                  setZoom(1);
                  setOffsetX(0);
                  setOffsetY(0);
                }}
                className="py-2 px-3 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remover</span>
              </button>
            )}
          </div>

          {/* Editing Sliders (Zoom, Position, Background) */}
          {sourceImage && (
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <ZoomIn className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400" />
                  <span>Ajuste e Enquadramento</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setOffsetX(0);
                    setOffsetY(0);
                  }}
                  className="text-[11px] text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Resetar</span>
                </button>
              </div>

              <div className="space-y-2.5">
                <div>
                  <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    <span>Zoom</span>
                    <span className="font-mono tabular-nums">{Math.round(zoom * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.6}
                    max={2.2}
                    step={0.05}
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                    className="w-full accent-teal-700"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      <span>Horizontal</span>
                      <span className="font-mono tabular-nums">{offsetX}%</span>
                    </div>
                    <input
                      type="range"
                      min={-50}
                      max={50}
                      step={2}
                      value={offsetX}
                      onChange={(e) => setOffsetX(Number(e.target.value))}
                      className="w-full accent-teal-700"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      <span>Vertical</span>
                      <span className="font-mono tabular-nums">{offsetY}%</span>
                    </div>
                    <input
                      type="range"
                      min={-50}
                      max={50}
                      step={2}
                      value={offsetY}
                      onChange={(e) => setOffsetY(Number(e.target.value))}
                      className="w-full accent-teal-700"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Fundo do logo
                  </span>
                  <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900">
                    <button
                      type="button"
                      onClick={() => setBgColor('#FFFFFF')}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                        bgColor === '#FFFFFF'
                          ? 'bg-slate-100 dark:bg-slate-800 text-teal-800 dark:text-cyan-300 font-semibold'
                          : 'text-slate-500'
                      }`}
                    >
                      Branco
                    </button>
                    <button
                      type="button"
                      onClick={() => setBgColor('transparent')}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                        bgColor === 'transparent'
                          ? 'bg-slate-100 dark:bg-slate-800 text-teal-800 dark:text-cyan-300 font-semibold'
                          : 'text-slate-500'
                      }`}
                    >
                      Transparente
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave()}
              className="px-4 py-2 rounded-lg bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Salvando...' : 'Salvar Logo'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
