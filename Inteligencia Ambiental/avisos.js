// ===========================================================================
// avisos.js · Qué sonidos se vigilan y cómo se decide avisar
// Sin DOM: recibe lo que perciben los modelos (embeddings de CLAP, si hay persona,
// los puntos de la mano, el texto reconocido) y devuelve decisiones.
// ===========================================================================

// ===========================================================================
// 1. SONIDOS
// ===========================================================================
// prioridad: "urgente" (rojo), "alta" (ámbar) o "informativa" (azul).
// condicion: "siempre", "sinPersona" (solo avisa si la cámara NO ve a nadie)
//            o "conPersona" (solo avisa si la cámara SÍ ve a alguien).
// etiquetas: frases en inglés para CLAP («This is a sound of <etiqueta>.»). Su puntuación se suma.
// muestras:  grabaciones propias en la carpeta audios/. Si un sonido tiene muestras, se reconoce
//            comparándolo con ellas en lugar de con las frases (mucho más preciso).
// confirmar: filtro «k de n» por ventanas de audio (una cada 1,5 s).
// continuo:  sonido que dura (tele, voces, ducha): si deja de oírse, el aviso se cierra solo.
// variable:  sonido que cambia cada vez (tele, voces): se reconoce por las frases Y por las grabaciones,
//            y cuenta la que dé más; dos grabaciones de la tele apenas se parecen entre sí.
// critico:   nunca se descarta aunque el sonido se parezca a una grabación de otro aparato.
// esperaMs:  tras un aviso, tiempo en que no se repite el mismo sonido. Si la persona desactiva el aviso
//            de un sonido puntual (no continuo), la espera se acorta a CONFIG.rearmeMs: puede volver a sonar.
export const SONIDOS = {
  humo: {
    palabra: "Alarma de incendio",
    texto: "Suena la alarma antiincendios",
    icono: "🔥",
    prioridad: "urgente",
    condicion: "siempre",
    etiquetas: ["a smoke alarm beeping loudly", "a fire alarm"],
    muestras: ["audios/alarma-1.wav", "audios/alarma-2.wav"],
    umbral: 0.35, // más bajo que el resto: una alarma sintética de 3 kHz da ≈ 0,4
    // Una alarma de humo no para de sonar; un pitido de electrodoméstico dura 1 o 2 ventanas.
    // Pedir 3 de 4 ventanas (≈ 5 s) evita que cualquier pitido dispare la alarma.
    confirmar: { k: 3, n: 4 },
    esperaMs: 60000,
    critico: true,
  },
  telefonillo: {
    palabra: "Telefonillo",
    texto: "Llaman al telefonillo",
    icono: "🔔",
    prioridad: "alta",
    condicion: "siempre",
    etiquetas: ["an intercom buzzer", "a doorbell ringing"],
    muestras: ["audios/telefonillo-1.wav", "audios/telefonillo-2.wav"],
    umbral: 0.45,
    confirmar: { k: 1, n: 1 }, // suena una vez y hay que avisar ya
    esperaMs: 20000,
  },
  horno: {
    palabra: "Horno",
    texto: "El horno ha terminado",
    icono: "⏲️",
    prioridad: "alta",
    condicion: "siempre",
    etiquetas: ["an oven timer beeping"],
    muestras: ["audios/horno-1.wav", "audios/horno-2.wav"],
    umbral: 0.45,
    confirmar: { k: 2, n: 3 },
    esperaMs: 60000,
  },
  microondas: {
    palabra: "Microondas",
    texto: "El microondas ha terminado",
    icono: "🍽️",
    prioridad: "informativa",
    condicion: "siempre",
    etiquetas: ["a microwave oven beeping"],
    muestras: ["audios/microondas-1.wav", "audios/microondas-2.wav"],
    umbral: 0.45,
    // 2 de 3: el principio del pitido del horno se parece al del microondas en una ventana suelta
    confirmar: { k: 2, n: 3 },
    esperaMs: 60000,
  },
  lavadora: {
    palabra: "Lavadora",
    texto: "La lavadora ha terminado",
    icono: "🧺",
    prioridad: "informativa",
    condicion: "siempre",
    etiquetas: ["a washing machine playing a melody when it finishes"],
    muestras: ["audios/lavadora-1.wav", "audios/lavadora-2.wav"],
    umbral: 0.45,
    confirmar: { k: 2, n: 3 },
    esperaMs: 120000,
  },
  tele: {
    palabra: "Televisión",
    texto: "La tele está encendida y no estás",
    icono: "📺",
    prioridad: "informativa",
    condicion: "sinPersona",
    etiquetas: ["a television playing"],
    muestras: ["audios/television-1.wav", "audios/television-2.wav"],
    variable: true,
    umbral: 0.35,
    confirmar: { k: 8, n: 10 }, // ≈ 15 s sonando
    esperaMs: 30 * 60000,
    continuo: true,
    grupo: "voces", // tele y voces se confunden: no se avisa de las dos a la vez
  },
  voces: {
    palabra: "Voces",
    texto: "Se oye hablar a alguien y no estás",
    icono: "🗣️",
    prioridad: "informativa",
    condicion: "sinPersona",
    etiquetas: ["people talking"],
    muestras: ["audios/voces-1.wav", "audios/voces-2.wav"],
    variable: true,
    umbral: 0.35,
    confirmar: { k: 8, n: 10 },
    esperaMs: 10 * 60000,
    continuo: true,
    grupo: "voces",
  },
  ducha: {
    palabra: "Ducha",
    texto: "La ducha está abierta y estás aquí",
    icono: "🚿",
    prioridad: "alta",
    condicion: "conPersona",
    etiquetas: ["a shower running", "water splashing in a shower"],
    muestras: ["audios/ducha-1.wav", "audios/ducha-2.wav"],
    umbral: 0.4,
    confirmar: { k: 6, n: 8 }, // ≈ 12 s de agua
    esperaMs: 10 * 60000,
    continuo: true,
  },
};

// Sonidos que NO merecen aviso. Sin ellos CLAP reparte el 100 % entre los de arriba
// y cualquier ruido acabaría siendo uno de ellos.
export const OTROS = {
  "a washing machine running": "la lavadora en marcha",
  "water running from a kitchen tap": "el grifo",
  footsteps: "pasos",
  "a door closing": "una puerta",
  "dishes and cutlery clinking": "platos y cubiertos",
  "a vacuum cleaner": "la aspiradora",
  "keyboard typing": "un teclado",
  rain: "lluvia",
  "a quiet room": "silencio",
};

export const PRIORIDADES = {
  urgente: { nombre: "Urgente", orden: 0 },
  alta: { nombre: "Alta", orden: 1 },
  informativa: { nombre: "Informativa", orden: 2 },
};

// ===========================================================================
// 2. CONFIGURACIÓN
// ===========================================================================
export const CONFIG = {
  audio: {
    frecuencia: 48000, // CLAP trabaja a 48 kHz
    ventanaSeg: 3, // cada predicción usa 3 s de audio…
    saltoSeg: 1.5, // …y se hace cada 1,5 s
    energiaMin: 0.003, // RMS por debajo del cual la ventana es silencio y no se clasifica
  },
  clap: {
    // Las similitudes coseno se convierten en probabilidades con softmax(escala · coseno).
    // 18 es la escala que reproduce las probabilidades del modelo CLAP completo (medida con 50 clips).
    escala: 18,
  },
  muestras: {
    // Parecido (coseno) mínimo con una grabación propia para reconocer el sonido.
    // Medido con vuestras grabaciones: el mismo aparato se parece 0,77–1,00 entre grabaciones;
    // aparatos distintos, como mucho 0,79 (y 0,72 la tele con el telefonillo).
    umbral: 0.75,
    margen: 0.05, // el mejor tiene que ganar al segundo por al menos esto
  },
  continuoSilencioMs: 45000, // un aviso de sonido continuo se cierra si lleva 45 s sin oírse
  // Tras desactivar un sonido puntual (microondas, telefonillo…), puede volver a avisar a los 5 s.
  // Esos 5 s evitan que el final del pitido que acaba de sonar dé un segundo aviso.
  rearmeMs: 5000,

  // Telegram
  telegram: {
    esperaConPersonaMs: 30000, // la persona está delante: 30 s para reaccionar antes de escribirle
    // Repetición mientras no se desactive
    repetirMs: { urgente: 15000, alta: 30000, informativa: 60000 },
  },

  // Persona en la habitación (COCO-SSD)
  persona: {
    umbral: 0.5, // score mínimo de la clase «person»
    proporcion: 0.6, // «k de n» en el tiempo: persona en el 60 % de las detecciones del último segundo
    ventanaMs: 1000,
    memoriaMs: 4000, // si deja de verse, se considera presente 4 s más (se gira, se agacha)
  },

  // Palma abierta para desactivar (Hand Landmarker)
  palma: {
    dedoExtendido: 1.2, // un dedo está extendido si d(muñeca, punta) > 1,2 · d(muñeca, PIP)
    pulgarExtendido: 0.45, // pulgar extendido si d(punta del pulgar, MCP del índice) > 0,45 · tamaño de la mano
    mantenerMs: 1000, // hay que mantenerla 1 s (defensa contra el problema de Midas)
    huecoMs: 250, // fotogramas sueltos sin palma que se perdonan
    esperaMs: 2000, // tras desactivar, 2 s sin aceptar otra palma
  },

};

// ===========================================================================
// 3. AUDIO: utilidades
// ===========================================================================

// Raíz de la media de los cuadrados: lo «fuerte» que suena la ventana
export function energia(muestras) {
  let suma = 0;
  for (let i = 0; i < muestras.length; i++) suma += muestras[i] * muestras[i];
  return Math.sqrt(suma / muestras.length);
}

// Trozos de 3 s de una grabación propia, saltando las partes en silencio
export function trocear(muestras, largo, salto) {
  if (muestras.length <= largo) {
    const v = new Float32Array(largo);
    v.set(muestras);
    return [v];
  }
  const trozos = [];
  for (let i = 0; i + largo <= muestras.length; i += salto) trozos.push(muestras.slice(i, i + largo));
  const energias = trozos.map(energia);
  const max = Math.max(...energias);
  return trozos.filter((_, i) => energias[i] >= 0.3 * max);
}

// ===========================================================================
// 4. CLAP: de embeddings a puntuaciones por sonido
// ===========================================================================

// Todas las etiquetas que se pasan a CLAP: las de los sonidos y las de OTROS
export const ETIQUETAS = [...Object.values(SONIDOS).flatMap((s) => s.etiquetas), ...Object.keys(OTROS)];
const SONIDO_DE_ETIQUETA = Object.fromEntries(
  Object.entries(SONIDOS).flatMap(([id, s]) => s.etiquetas.map((e) => [e, id]))
);

// Nombre en español de lo que más se parece a la ventana, para enseñar «Oigo: …»
export const nombreDeEtiqueta = (etiqueta) =>
  OTROS[etiqueta] ?? SONIDOS[SONIDO_DE_ETIQUETA[etiqueta]]?.palabra.toLowerCase() ?? etiqueta;

export function normalizar(v) {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  return Array.from(v, (x) => x / n);
}

const coseno = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};

// audio: embedding de la ventana (normalizado)
// textos: embeddings normalizados de ETIQUETAS, en el mismo orden
// prototipos: { lavadora: [emb, emb…], … } con los embeddings de las grabaciones propias
// Devuelve { porSonido: { id: { score, fuente } }, mejor: { etiqueta, score } }
export function puntuar(audio, textos, prototipos = {}) {
  // 1. Frases: softmax(escala · coseno) sobre todas las etiquetas
  const logits = textos.map((t) => CONFIG.clap.escala * coseno(audio, t));
  const max = Math.max(...logits);
  const exps = logits.map((l) => Math.exp(l - max));
  const total = exps.reduce((a, b) => a + b, 0);
  const probs = exps.map((e) => e / total);

  const porSonido = {};
  for (const id of Object.keys(SONIDOS)) porSonido[id] = { score: 0, fuente: "texto" };
  probs.forEach((p, i) => {
    const id = SONIDO_DE_ETIQUETA[ETIQUETAS[i]];
    if (id) porSonido[id].score += p;
  });
  const iMejor = probs.indexOf(Math.max(...probs));
  const mejor = { etiqueta: ETIQUETAS[iMejor], score: probs[iMejor] };

  // 2. Grabaciones propias: el sonido con la grabación más parecida (vecino más cercano)
  const parecidos = Object.entries(prototipos)
    .filter(([, embs]) => embs.length > 0)
    .map(([id, embs]) => ({ id, sim: Math.max(...embs.map((e) => coseno(audio, e))) }))
    .sort((a, b) => b.sim - a.sim);
  const porTexto = Object.fromEntries(Object.entries(porSonido).map(([id, p]) => [id, p.score]));
  if (parecidos.length > 0) {
    const [primero, segundo] = parecidos;
    const reconocido =
      primero.sim >= CONFIG.muestras.umbral && primero.sim - (segundo?.sim ?? -1) >= CONFIG.muestras.margen;
    for (const { id, sim } of parecidos) {
      porSonido[id] = { score: reconocido && id === primero.id ? sim : 0, fuente: "muestra", parecido: sim };
    }
    // Si la ventana se parece claramente a una grabación, se explica por ella: los sonidos que solo
    // tienen frases no cuentan en esta ventana (salvo los críticos, como la alarma de incendio).
    // Sonidos variables (tele, voces): si las frases encajan mejor que las grabaciones, cuentan las frases
    for (const { id } of parecidos) {
      if (SONIDOS[id].variable && porTexto[id] / SONIDOS[id].umbral > porSonido[id].score / CONFIG.muestras.umbral) {
        porSonido[id] = { score: porTexto[id], fuente: "texto", parecido: porSonido[id].parecido };
      }
    }
    if (reconocido) {
      for (const id of Object.keys(SONIDOS)) {
        if (id !== primero.id && porSonido[id].fuente === "texto" && !SONIDOS[id].critico) porSonido[id].score = 0;
      }
      mejor.muestra = { id: primero.id, parecido: primero.sim };
    }
  }
  return { porSonido, mejor };
}

// Umbral que se aplica a un sonido según de dónde salga su puntuación
export const umbralDe = (id, fuente) => (fuente === "muestra" ? CONFIG.muestras.umbral : SONIDOS[id].umbral);

// ===========================================================================
// 5. OÍDO: confirmar un sonido con el filtro «k de n»
// ===========================================================================
export class Oido {
  constructor() {
    this.historial = Object.fromEntries(Object.keys(SONIDOS).map((id) => [id, []]));
  }

  // porSonido: lo que devuelve puntuar(), o null si la ventana era silencio
  procesar(porSonido) {
    const confirmados = [];
    const oidos = []; // sonidos que han superado el umbral en esta ventana (aunque no estén confirmados)
    for (const [id, sonido] of Object.entries(SONIDOS)) {
      const { score = 0, fuente = "texto" } = porSonido?.[id] ?? {};
      const supera = score >= umbralDe(id, fuente);
      const h = this.historial[id];
      h.push(supera);
      while (h.length > sonido.confirmar.n) h.shift();
      if (supera) oidos.push({ id, score, fuente });
      const veces = h.filter(Boolean).length;
      if (veces >= sonido.confirmar.k) {
        const como = fuente === "muestra" ? "se parece a tu grabación" : "según CLAP";
        const cuando = sonido.confirmar.n === 1 ? "oído ahora" : `oído en ${veces} de las últimas ${h.length} ventanas`;
        confirmados.push({ id, score, fuente, motivo: `${cuando}, ${como}` });
        h.length = 0; // un mismo sonido no confirma dos veces seguidas
      }
    }
    return { confirmados, oidos };
  }
}

// ===========================================================================
// 6. VISIÓN: ¿hay una persona en la habitación?
// ===========================================================================
export class Presencia {
  constructor() {
    this.ventana = [];
    this.vistaEn = null;
    this.presente = false;
  }

  // hayPersona: COCO-SSD ha visto «person» en esta detección. Devuelve "entra", "sale" o null.
  agregar(hayPersona, ahora) {
    const { proporcion, ventanaMs, memoriaMs } = CONFIG.persona;
    this.ventana.push({ t: ahora, v: hayPersona });
    while (this.ventana.length > 1 && ahora - this.ventana[0].t > ventanaMs) this.ventana.shift();
    const vistas = this.ventana.filter((f) => f.v).length;
    if (hayPersona && vistas >= Math.ceil(proporcion * this.ventana.length)) this.vistaEn = ahora;
    const antes = this.presente;
    this.presente = this.vistaEn !== null && ahora - this.vistaEn < memoriaMs;
    if (this.presente && !antes) return "entra";
    if (!this.presente && antes) return "sale";
    return null;
  }
}

// ===========================================================================
// 7. MANO: palma abierta mantenida = desactivar
// ===========================================================================
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const DEDOS = [
  [6, 8], // índice: PIP, punta
  [10, 12], // corazón
  [14, 16], // anular
  [18, 20], // meñique
];

// mano: los 21 worldLandmarks (en metros) de una mano. Vale la palma o el dorso: cuenta la mano abierta.
export function manoAbierta(mano) {
  const { dedoExtendido, pulgarExtendido } = CONFIG.palma;
  const muñeca = mano[0];
  const tamaño = dist(mano[0], mano[9]);
  const dedos = DEDOS.every(([pip, punta]) => dist(muñeca, mano[punta]) > dedoExtendido * dist(muñeca, mano[pip]));
  const pulgar = dist(mano[4], mano[5]) > pulgarExtendido * tamaño;
  return dedos && pulgar;
}

export class Palma {
  constructor() {
    this.desde = null; // desde cuándo se ve la palma abierta
    this.ultimaVista = null;
    this.armada = true; // tras desactivar hay que bajar la mano antes de volver a usarla
    this.bloqueadaHasta = 0;
  }

  // manos: lista de manos (worldLandmarks). Devuelve { progreso: 0–1, confirmada: bool }
  actualizar(manos, ahora) {
    const { mantenerMs, huecoMs } = CONFIG.palma;
    const abierta = manos.some(manoAbierta);
    if (abierta) {
      this.ultimaVista = ahora;
      if (this.desde === null) this.desde = ahora;
    } else if (this.ultimaVista === null || ahora - this.ultimaVista > huecoMs) {
      this.desde = null;
      this.armada = true;
    }
    if (this.desde === null || !this.armada || ahora < this.bloqueadaHasta) return { progreso: 0, confirmada: false };
    const progreso = Math.min(1, (ahora - this.desde) / mantenerMs);
    if (progreso >= 1) {
      this.armada = false;
      this.bloqueadaHasta = ahora + CONFIG.palma.esperaMs;
      return { progreso: 1, confirmada: true };
    }
    return { progreso, confirmada: false };
  }
}

// ===========================================================================
// 8. AVISOS: crear, escribir por Telegram, cerrar
// ===========================================================================
let siguienteId = 1;

const cumpleCondicion = (sonido, presente) =>
  sonido.condicion === "siempre" ||
  (sonido.condicion === "sinPersona" && !presente) ||
  (sonido.condicion === "conPersona" && presente);

export class Avisador {
  constructor() {
    this.activos = [];
    this.bloqueadoHasta = {}; // id del sonido → hasta cuándo no puede volver a avisar
  }

  // Un sonido confirmado por el Oido
  nuevoSonido({ id, score, fuente, motivo }, ahora, presente) {
    const sonido = SONIDOS[id];
    if (!cumpleCondicion(sonido, presente)) return null;
    const ocupado = this.activos.some((a) => a.sonido === id || (sonido.grupo && SONIDOS[a.sonido].grupo === sonido.grupo));
    const reciente = ahora < (this.bloqueadoHasta[id] ?? 0);
    if (ocupado || reciente) return null;
    this.bloqueadoHasta[id] = ahora + sonido.esperaMs;
    const aviso = {
      id: siguienteId++,
      sonido: id,
      palabra: sonido.palabra,
      texto: sonido.texto,
      icono: sonido.icono,
      prioridad: sonido.prioridad,
      confianza: score,
      fuente,
      porque: motivo,
      creadoEn: ahora,
      oidoEn: ahora,
      conPersonaDesde: presente ? ahora : null,
      telegram: { enviados: 0, ultimo: null },
    };
    this.activos.push(aviso);
    return aviso;
  }

  // Se vuelve a oír un sonido que ya tiene aviso (para los sonidos continuos)
  oido(id, ahora) {
    for (const a of this.activos) if (a.sonido === id) a.oidoEn = ahora;
  }

  // Cada segundo. Devuelve las acciones: escribir por Telegram o cerrar avisos que ya no hacen falta.
  tick(ahora, presente) {
    const acciones = [];
    for (const aviso of [...this.activos]) {
      const sonido = SONIDOS[aviso.sonido];

      // El sistema decide cuándo no hace falta seguir avisando
      if (sonido.condicion === "sinPersona" && presente) {
        acciones.push({ tipo: "cerrar", aviso: this.cerrar(aviso.id), motivo: "has vuelto a la habitación" });
        continue;
      }
      if (sonido.continuo && ahora - aviso.oidoEn > CONFIG.continuoSilencioMs) {
        acciones.push({ tipo: "cerrar", aviso: this.cerrar(aviso.id), motivo: "ha dejado de sonar" });
        continue;
      }

      // Telegram: inmediato si no hay nadie; tras 30 s sin respuesta si la persona está delante
      if (presente) aviso.conPersonaDesde ??= ahora;
      else aviso.conPersonaDesde = null;
      const repetir = CONFIG.telegram.repetirMs[aviso.prioridad];
      const puedeRepetir = aviso.telegram.ultimo === null || ahora - aviso.telegram.ultimo >= repetir;
      let motivo = null;
      if (!presente) motivo = "no te veo en la habitación";
      else if (ahora - aviso.conPersonaDesde >= CONFIG.telegram.esperaConPersonaMs) motivo = "no has respondido en 30 s";
      if (motivo && puedeRepetir) {
        aviso.telegram.ultimo = ahora;
        aviso.telegram.enviados++;
        acciones.push({ tipo: "telegram", aviso, motivo });
      }
    }
    return acciones;
  }

  // Desactivar un aviso (botón o palma) o cerrarlo el propio sistema.
  // porPersona: lo ha desactivado la persona. Si el sonido es puntual, puede volver a avisar en 5 s.
  cerrar(idAviso, porPersona = false, ahora = Date.now()) {
    const aviso = this.activos.find((a) => a.id === idAviso) ?? null;
    this.activos = this.activos.filter((a) => a.id !== idAviso);
    if (aviso && porPersona && !SONIDOS[aviso.sonido].continuo) {
      this.bloqueadoHasta[aviso.sonido] = ahora + CONFIG.rearmeMs;
    }
    return aviso;
  }

  // Los avisos ordenados: primero los más urgentes, y a igualdad, el más reciente
  ordenados() {
    return [...this.activos].sort(
      (a, b) => PRIORIDADES[a.prioridad].orden - PRIORIDADES[b.prioridad].orden || b.creadoEn - a.creadoEn
    );
  }

  // El aviso que se desactiva con la palma: el primero de la lista
  principal() {
    return this.ordenados()[0] ?? null;
  }
}
