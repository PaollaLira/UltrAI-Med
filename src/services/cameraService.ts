export interface CameraCapabilitiesState {
  hasMultipleCameras: boolean;
  hasTorch: boolean;
  isTorchOn: boolean;
}

class CameraService {
  private activeStream: MediaStream | null = null;
  private currentFacingMode: 'environment' | 'user' = 'environment';
  private torchState = false;

  public async startCamera(
    videoElement: HTMLVideoElement,
    facingMode: 'environment' | 'user' = 'environment'
  ): Promise<CameraCapabilitiesState> {
    this.stopCamera();
    this.currentFacingMode = facingMode;

    const constraints: MediaStreamConstraints = {
      audio: false,
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.activeStream = stream;
      videoElement.srcObject = stream;
      await videoElement.play();

      const track = stream.getVideoTracks()[0];
      const capabilities = (track?.getCapabilities ? track.getCapabilities() : {}) as {
        torch?: boolean;
      };

      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');

      return {
        hasMultipleCameras: videoInputs.length > 1,
        hasTorch: !!capabilities.torch,
        isTorchOn: false,
      };
    } catch (err) {
      console.error('Falha ao iniciar stream da câmera:', err);
      throw err;
    }
  }

  public async toggleTorch(): Promise<boolean> {
    if (!this.activeStream) return false;
    const track = this.activeStream.getVideoTracks()[0];
    if (!track) return false;

    try {
      this.torchState = !this.torchState;
      // applyConstraints com torch (suportado no Chrome Android e Safari iOS recente)
      await track.applyConstraints({
        advanced: [{ torch: this.torchState } as MediaTrackConstraintSet],
      });
      return this.torchState;
    } catch (err) {
      console.warn('Lanterna/Torch não suportada neste dispositivo:', err);
      return false;
    }
  }

  public captureSnapshot(videoElement: HTMLVideoElement): string {
    const srcW = videoElement.videoWidth || 1280;
    const srcH = videoElement.videoHeight || 720;
    const maxDim = 1800;
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(srcW * scale));
    canvas.height = Math.max(1, Math.round(srcH * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Não foi possível obter contexto 2D para captura');
    }

    // Se estiver na câmera frontal, espelha para visualização natural
    if (this.currentFacingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }

    ctx.drawImage(videoElement, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.9);
  }

  public async compressImageFile(
    file: File,
    maxDim = 1800,
    quality = 0.9
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const rawDataUrl = event.target?.result as string;
        if (!rawDataUrl) {
          reject(new Error('Falha ao ler arquivo de imagem.'));
          return;
        }
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = () => resolve(rawDataUrl);
        img.src = rawDataUrl;
      };
      reader.onerror = () => reject(new Error('Falha ao carregar imagem.'));
      reader.readAsDataURL(file);
    });
  }

  public async rotateImageDataUrl(
    sourceDataUrl: string,
    degrees: 90 | 180 | 270 = 90,
    quality = 0.92
  ): Promise<string> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const swapAxes = degrees === 90 || degrees === 270;
        const canvas = document.createElement('canvas');
        canvas.width = swapAxes ? img.height : img.width;
        canvas.height = swapAxes ? img.width : img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(sourceDataUrl);
          return;
        }
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((degrees * Math.PI) / 180);
        ctx.drawImage(img, -img.width / 2, -img.height / 2);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(sourceDataUrl);
      img.src = sourceDataUrl;
    });
  }

  public async cropImageDataUrl(
    sourceDataUrl: string,
    rect: { x: number; y: number; width: number; height: number },
    quality = 0.92
  ): Promise<string> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const clampedX = Math.max(0, Math.min(0.95, rect.x));
        const clampedY = Math.max(0, Math.min(0.95, rect.y));
        const clampedW = Math.max(0.05, Math.min(1 - clampedX, rect.width));
        const clampedH = Math.max(0.05, Math.min(1 - clampedY, rect.height));

        const sx = Math.round(clampedX * img.width);
        const sy = Math.round(clampedY * img.height);
        const sw = Math.max(1, Math.round(clampedW * img.width));
        const sh = Math.max(1, Math.round(clampedH * img.height));

        const canvas = document.createElement('canvas');
        canvas.width = sw;
        canvas.height = sh;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(sourceDataUrl);
          return;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(sourceDataUrl);
      img.src = sourceDataUrl;
    });
  }

  public stopCamera(): void {
    if (this.activeStream) {
      this.activeStream.getTracks().forEach((track) => track.stop());
      this.activeStream = null;
      this.torchState = false;
    }
  }
}

export const cameraService = new CameraService();
