// Utilitário de alerta sonoro e síntese de voz (TTS) para avisos operacionais

let activeUtterance: SpeechSynthesisUtterance | null = null;
let hasUserInteracted = false;
let pendingVoiceAlert: string | null = null;
let lastPlayedTime = 0;
let lastPlayedMessage = '';

const checkHasInteracted = (): boolean => {
  if (hasUserInteracted) return true;
  if (typeof navigator !== 'undefined' && (navigator as any).userActivation?.hasBeenActive) {
    hasUserInteracted = true;
    return true;
  }
  return false;
};

// Desbloqueia contexto de áudio e fala no primeiro gesto do usuário
if (typeof window !== 'undefined') {
  const handleInteraction = () => {
    hasUserInteracted = true;
    try {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.resume();
      }
    } catch {}

    if (pendingVoiceAlert) {
      const msg = pendingVoiceAlert;
      pendingVoiceAlert = null;
      playSimilarPlatesVoiceAlert(msg, true);
    }
  };

  // Listeners com capture para garantir captura mesmo com stopPropagation em botões
  window.addEventListener('click', handleInteraction, { capture: true, passive: true });
  window.addEventListener('keydown', handleInteraction, { capture: true, passive: true });
  window.addEventListener('pointerdown', handleInteraction, { capture: true, passive: true });
  window.addEventListener('touchstart', handleInteraction, { capture: true, passive: true });

  // Pré-carrega vozes do navegador
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => {
        window.speechSynthesis.getVoices();
      };
    } catch {}
  }
}

export const playNotificationChime = () => {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;

    // Primeiro tom: 587.33 Hz (D5)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, now);
    gain1.gain.setValueAtTime(0.08, now);
    gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.22);

    // Segundo tom: 880 Hz (A5)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880, now + 0.1);
    gain2.gain.setValueAtTime(0.08, now + 0.1);
    gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.1);
    osc2.stop(now + 0.4);
  } catch {
    // Autoplay policy or unsupported audio context
  }
};

const getFemalePtVoice = (): SpeechSynthesisVoice | null => {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  return (
    voices.find(
      (v) =>
        v.lang.toLowerCase().replace('_', '-').startsWith('pt') &&
        (v.name.toLowerCase().includes('female') ||
          v.name.toLowerCase().includes('mulher') ||
          v.name.toLowerCase().includes('luciana') ||
          v.name.toLowerCase().includes('maria') ||
          v.name.toLowerCase().includes('letícia') ||
          v.name.toLowerCase().includes('francisca') ||
          v.name.toLowerCase().includes('heloisa') ||
          v.name.toLowerCase().includes('fernanda') ||
          v.name.toLowerCase().includes('victoria') ||
          v.name.toLowerCase().includes('google português') ||
          v.name.toLowerCase().includes('brasil') ||
          v.name.toLowerCase().includes('brazil'))
    ) ||
    voices.find((v) => v.lang.toLowerCase().replace('_', '-').startsWith('pt')) ||
    voices[0] ||
    null
  );
};

export const playSimilarPlatesVoiceAlert = (
  message: string = 'Há vagões com final de placa parecidas, fique atento na OCR',
  force: boolean = false
) => {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

  const now = Date.now();
  // Evita disparos duplicados em cascata (ex: StrictMode do React ou múltiplos re-renders),
  // a menos que o usuário clique explicitamente (force = true)
  if (!force && message === lastPlayedMessage && now - lastPlayedTime < 2500) {
    return;
  }
  lastPlayedTime = now;
  lastPlayedMessage = message;

  // Se o usuário ainda não tiver interagido com o documento (ex: carregamento direto via URL nova aba),
  // guarda o alerta para disparar no primeiro toque/clique
  if (!checkHasInteracted() && typeof document !== 'undefined' && document.visibilityState === 'visible') {
    pendingVoiceAlert = message;
  }

  // Toca o chime suave imediatamente
  playNotificationChime();

  const executeSpeak = () => {
    try {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.resume();
      }

      const utterance = new SpeechSynthesisUtterance(message);
      activeUtterance = utterance; // Evita que o garbage collector do Chromium corte a voz
      utterance.lang = 'pt-BR';
      utterance.rate = 1.0;
      utterance.pitch = 1.18; // Modulação de voz feminina

      const voice = getFemalePtVoice();
      if (voice) {
        utterance.voice = voice;
      }

      utterance.onend = () => {
        activeUtterance = null;
      };
      utterance.onerror = (e) => {
        // Se falhou por não permissão de autoplay, armazena para a primeira interação do usuário
        if ((e as unknown as { error?: string }).error === 'not-allowed') {
          pendingVoiceAlert = message;
        }
        activeUtterance = null;
      };

      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignora silenciosamente
    }
  };

  const speakWhenReady = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const voices = window.speechSynthesis.getVoices();
    if (voices && voices.length > 0) {
      executeSpeak();
      return;
    }

    // Se as vozes ainda estão carregando (comportamento padrão do Chromium/Edge)
    let fired = false;
    const onVoicesReady = () => {
      if (fired) return;
      fired = true;
      try {
        window.speechSynthesis.removeEventListener('voiceschanged', onVoicesReady);
      } catch {}
      executeSpeak();
    };

    try {
      window.speechSynthesis.addEventListener('voiceschanged', onVoicesReady, { once: true });
    } catch {}

    // Fallback rápido caso voiceschanged não seja disparado pelo navegador
    setTimeout(() => {
      if (!fired) {
        fired = true;
        try {
          window.speechSynthesis.removeEventListener('voiceschanged', onVoicesReady);
        } catch {}
        executeSpeak();
      }
    }, 120);
  };

  // Se houver síntese anterior ativa, cancela antes do novo speak
  if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
    setTimeout(speakWhenReady, 40);
  } else {
    speakWhenReady();
  }
};
