// La casa escucha por ti · Grupo 1 (Marcos Romo Poveda, Antonio de Mariano, Angelica Dilessey)
// Micrófono → CLAP (¿qué ha sonado?) · Cámara → COCO-SSD (¿hay alguien?) y Hand Landmarker (¿palma?)
// Avisos → panel de color y Telegram
// Las decisiones están en avisos.js; aquí se conectan los sensores, los modelos y la página.
// Todo se procesa en el navegador: a Telegram solo llega el texto del aviso.

// ===========================================================================
// 1. Importar (versiones fijadas, nunca @latest)
// ===========================================================================
import {
  env,
  AutoTokenizer,
  AutoProcessor,
  ClapTextModelWithProjection,
  ClapAudioModelWithProjection,
} from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";
import { FilesetResolver, HandLandmarker, DrawingUtils } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.2/vision_bundle.mjs";
import {
  SONIDOS,
  PRIORIDADES,
  CONFIG,
  ETIQUETAS,
  nombreDeEtiqueta,
  puntuar,
  normalizar,
  energia,
  trocear,
  Oido,
  Presencia,
  Palma,
  Avisador,
} from "./avisos.js";

env.allowLocalModels = false; // los modelos se descargan de Hugging Face (y se quedan en la caché)

const CLAP_MODEL = "Xenova/clap-htsat-unfused";
const MP_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.2/wasm";
const HAND_MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

// ===========================================================================
// 2. Página y utilidades
// ===========================================================================
const $ = (selector) => document.querySelector(selector);
const video = $("#webcam");
const canvas = $("#overlay");
const ctx = canvas.getContext("2d");
const panelAvisos = $("#panelAvisos");
const listaAvisos = $("#listaAvisos");

function setText(id, text) {
  const el = document.getElementById(id);
  if (el.textContent !== text) el.textContent = text; // solo se toca el DOM si cambia
}

const pct = (x) => `${Math.round(Math.min(x, 1) * 100)} %`;
const hace = (t) => {
  const s = Math.round((Date.now() - t) / 1000);
  return s < 60 ? `hace ${s} s` : `hace ${Math.round(s / 60)} min`;
};

let toastHasta = 0;
function toast(texto) {
  setText("toast", texto);
  toastHasta = Date.now() + 5000;
}

// Lista de cargas de la pantalla de inicio
function paso(nombre) {
  const li = document.createElement("li");
  li.textContent = nombre;
  $("#cargas").append(li);
  return {
    texto: (t) => (li.textContent = `${nombre}: ${t}`),
    ok: (t) => {
      li.textContent = t ? `${nombre}: ${t}` : nombre;
      li.className = "ok";
    },
    error: (e) => {
      li.textContent = `${nombre}: ${e.message}`;
      li.className = "error";
    },
  };
}

// ===========================================================================
// 3. Registro (CSV): cada sonido, aviso, mensaje y desactivación
// ===========================================================================
const registro = [];
const presencia = new Presencia();

function log(evento, sonido = "", confianza = "", detalle = "") {
  registro.push([
    new Date().toISOString(),
    evento,
    sonido ? SONIDOS[sonido].palabra : "",
    confianza === "" ? "" : confianza.toFixed(2),
    presencia.presente ? "sí" : "no",
    detalle,
  ]);
  console.log(`[${evento}]`, sonido, detalle);
}

function descargarCsv() {
  const q = (v) => `"${String(v).replaceAll('"', '""')}"`;
  const filas = [["hora", "evento", "sonido", "confianza", "persona", "detalle"], ...registro];
  const blob = new Blob([filas.map((f) => f.map(q).join(",")).join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "registro-avisos.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

// ===========================================================================
// 4. Cargar los modelos
// ===========================================================================
let coco, hands, drawing;
let clap; // { tokenizer, processor, textModel, audioModel, textos, prototipos }

async function cargarCoco() {
  await tf.setBackend("webgl");
  await tf.ready();
  coco = await cocoSsd.load(); // lite_mobilenet_v2
}

async function cargarManos() {
  const vision = await FilesetResolver.forVisionTasks(MP_WASM);
  const opciones = (delegate) => ({
    baseOptions: { modelAssetPath: HAND_MODEL, delegate },
    runningMode: "VIDEO",
    numHands: 2,
  });
  try {
    hands = await HandLandmarker.createFromOptions(vision, opciones("GPU"));
  } catch {
    hands = await HandLandmarker.createFromOptions(vision, opciones("CPU"));
  }
  drawing = new DrawingUtils(ctx);
}

// CLAP por partes: el texto se codifica una vez; cada ventana de audio solo pasa por el modelo de audio
async function cargarClap(p) {
  const progreso = (e) => e.status === "progress_total" && p.texto(`descargando ${Math.round(e.progress)} %`);
  const opciones = { dtype: "q8", device: "wasm", progress_callback: progreso };
  const [tokenizer, processor, textModel, audioModel] = await Promise.all([
    AutoTokenizer.from_pretrained(CLAP_MODEL),
    AutoProcessor.from_pretrained(CLAP_MODEL),
    ClapTextModelWithProjection.from_pretrained(CLAP_MODEL, opciones),
    ClapAudioModelWithProjection.from_pretrained(CLAP_MODEL, opciones),
  ]);
  const frases = ETIQUETAS.map((e) => `This is a sound of ${e}.`);
  const { text_embeds } = await textModel(tokenizer(frases, { padding: true, truncation: true }));
  clap = { tokenizer, processor, textModel, audioModel, textos: text_embeds.tolist().map(normalizar), prototipos: {} };
}

async function embeddingAudio(muestras) {
  const entradas = await clap.processor(muestras);
  const { audio_embeds } = await clap.audioModel(entradas);
  return normalizar(audio_embeds.data);
}

// Grabaciones propias (audios/): cada trozo de 3 s con sonido se convierte en un embedding de referencia
async function cargarMuestras() {
  const { frecuencia, ventanaSeg, saltoSeg } = CONFIG.audio;
  let total = 0;
  for (const [id, sonido] of Object.entries(SONIDOS)) {
    if (!sonido.muestras.length) continue;
    clap.prototipos[id] = [];
    for (const ruta of sonido.muestras) {
      const datos = await (await fetch(ruta)).arrayBuffer();
      const decodificado = await new OfflineAudioContext(1, 1, frecuencia).decodeAudioData(datos); // remuestrea a 48 kHz
      for (const trozo of trocear(decodificado.getChannelData(0), frecuencia * ventanaSeg, frecuencia * saltoSeg)) {
        clap.prototipos[id].push(await embeddingAudio(trozo));
        total++;
      }
    }
  }
  return total;
}


// ===========================================================================
// 5. Avisos: crear, mostrar, enviar por Telegram y desactivar
// ===========================================================================
const avisador = new Avisador();

function nuevoAviso(confirmado) {
  const aviso = avisador.nuevoSonido(confirmado, Date.now(), presencia.presente);
  if (!aviso) return;
  log("aviso", aviso.sonido, aviso.confianza, aviso.porque);
  toast(`${aviso.icono} ${aviso.texto}`);
  ejecutar(avisador.tick(Date.now(), presencia.presente)); // si no hay nadie, Telegram ya
  pintarAvisos();
}

// Desactivar un aviso. via: "botón" o "palma"
// falso: la persona dice «No era eso» (el sistema se ha equivocado). Se cierra igual, pero queda
// apuntado como falso aviso en el registro para contar los falsos positivos.
function desactivar(aviso, via, falso = false) {
  if (!aviso || !avisador.cerrar(aviso.id, true)) return; // true: lo desactiva la persona
  const tras = `${Math.round((Date.now() - aviso.creadoEn) / 1000)} s después`;
  const con = via === "botón" ? "el botón" : "la palma";
  if (falso) {
    log(`no era eso (${via})`, aviso.sonido, aviso.confianza, `falso aviso · ${aviso.porque} · ${tras}`);
    toast(`✖ ${aviso.palabra}: anotado como falso aviso. Gracias`);
    if (aviso.telegram.enviados > 0) Telegram.enviar(`✖ ${aviso.icono} ${aviso.palabra}: anotado como falso aviso`);
  } else {
    log(`desactivado (${via})`, aviso.sonido, aviso.confianza, tras);
    toast(`✔ ${aviso.palabra}: desactivado con ${con}`);
    if (aviso.telegram.enviados > 0) Telegram.enviar(`✅ ${aviso.icono} ${aviso.palabra}: desactivado (${via})`);
  }
  pintarAvisos();
}

function ejecutar(acciones) {
  for (const accion of acciones) {
    if (accion.tipo === "telegram") {
      log("telegram", accion.aviso.sonido, accion.aviso.confianza, accion.motivo);
      Telegram.enviarAviso(accion.aviso, accion.motivo);
    } else if (accion.tipo === "cerrar" && accion.aviso) {
      log("cerrado solo", accion.aviso.sonido, accion.aviso.confianza, accion.motivo);
      toast(`${accion.aviso.icono} ${accion.aviso.palabra}: ${accion.motivo}`);
      if (accion.aviso.telegram.enviados > 0) Telegram.enviar(`ℹ️ ${accion.aviso.palabra}: ${accion.motivo}. Aviso cerrado.`);
    }
  }
  if (acciones.length) pintarAvisos();
}

function pintarAvisos() {
  const avisos = avisador.ordenados();
  panelAvisos.dataset.prioridad = avisos[0]?.prioridad ?? "ninguna";
  $("#vacio").hidden = avisos.length > 0;
  // Estado general de la cabecera: «Escuchando» o cuántos avisos hay y de qué prioridad
  const estado = $("#estadoGeneral");
  estado.dataset.prioridad = panelAvisos.dataset.prioridad;
  setText("estadoGeneral", avisos.length === 0 ? "Escuchando" :
    `${avisos.length} aviso${avisos.length > 1 ? "s" : ""} · ${PRIORIDADES[avisos[0].prioridad].nombre}`);
  // Se reconstruye solo si cambian los avisos; los tiempos se actualizan aparte
  const clave = avisos.map((a) => a.id).join(",");
  if (listaAvisos.dataset.clave !== clave) {
    listaAvisos.dataset.clave = clave;
    listaAvisos.replaceChildren(
      ...avisos.map((a) => {
        const li = document.createElement("li");
        li.className = "aviso";
        li.dataset.prioridad = a.prioridad;
        li.dataset.id = a.id;
        li.innerHTML = `
          <span class="aviso-icono" aria-hidden="true"></span>
          <span class="aviso-texto"></span>
          <span class="aviso-botones">
            <button type="button" class="desactivar">Desactivar</button>
            <button type="button" class="no-era">No era eso</button>
          </span>
          <span class="aviso-detalle"></span>`;
        li.querySelector(".aviso-icono").textContent = a.icono;
        li.querySelector(".aviso-texto").textContent = a.texto;
        li.querySelector(".desactivar").addEventListener("click", () => desactivar(a, "botón"));
        li.querySelector(".no-era").addEventListener("click", () => desactivar(a, "botón", true));
        return li;
      })
    );
  }
  // Detalle: prioridad, confianza, por qué ha avisado y qué pasa con Telegram
  for (const li of listaAvisos.children) {
    const a = avisos.find((x) => x.id === Number(li.dataset.id));
    if (!a) continue;
    const tg = a.telegram.enviados
      ? `Telegram: ${a.telegram.enviados} mensaje${a.telegram.enviados > 1 ? "s" : ""}`
      : presencia.presente
        ? `Telegram si no respondes en ${Math.max(0, Math.ceil((CONFIG.telegram.esperaConPersonaMs - (Date.now() - (a.conPersonaDesde ?? Date.now()))) / 1000))} s`
        : "Telegram: enviando";
    const detalle = li.querySelector(".aviso-detalle");
    const html = `<span class="etiqueta">${PRIORIDADES[a.prioridad].nombre}</span>` +
      `${a.fuente === "muestra" ? "Parecido a tu grabación" : "Confianza"} ${pct(a.confianza)} · ${hace(a.creadoEn)}<br>` +
      `${a.porque}<br>${tg}`;
    if (detalle.innerHTML !== html) detalle.innerHTML = html;
  }
}

// Cada segundo: Telegram, avisos que se cierran solos, tiempos del panel y la hora
setInterval(() => {
  setText("reloj", new Date().toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }));
  ejecutar(avisador.tick(Date.now(), presencia.presente));
  pintarAvisos();
  if (Date.now() > toastHasta) setText("toast", "");
}, 1000);

// ===========================================================================
// 6. Telegram: solo avisa (no se puede desactivar nada desde Telegram)
// ===========================================================================
const Telegram = {
  ajustes: JSON.parse(localStorage.getItem("aviso_telegram") || "{}"), // { token, chat }

  listo() {
    return Boolean(this.ajustes.token && this.ajustes.chat);
  },

  estado(texto) {
    setText("sTelegram", texto);
    setText("tgEstado", texto);
  },

  // Peticiones «simples» (formulario), sin preflight de CORS
  async llamar(metodo, params = {}, opciones = {}) {
    const cuerpo = new URLSearchParams(params);
    const url = `https://api.telegram.org/bot${this.ajustes.token}/${metodo}`;
    const r = await fetch(url, { method: "POST", body: cuerpo, ...opciones });
    if (opciones.mode === "no-cors") return null; // enviado, pero la respuesta no se puede leer
    const json = await r.json();
    if (!json.ok) throw new Error(json.description);
    return json.result;
  },

  async enviar(texto) {
    if (!this.listo()) return this.estado("sin configurar (Ajustes)");
    const params = { chat_id: this.ajustes.chat, text: texto };
    try {
      await this.llamar("sendMessage", params);
      this.estado(`enviado ${new Date().toLocaleTimeString()}`);
    } catch (e) {
      if (e instanceof TypeError) {
        // Red o CORS: se reintenta sin leer la respuesta (el mensaje llega igual)
        await this.llamar("sendMessage", params, { mode: "no-cors" }).catch(() => {});
        this.estado("enviado sin confirmación");
      } else {
        this.estado(`error: ${e.message}`);
      }
    }
  },

  enviarAviso(aviso, motivo) {
    const texto =
      `${aviso.icono} ${aviso.texto}\n` +
      `Prioridad ${PRIORIDADES[aviso.prioridad].nombre.toLowerCase()} · ${motivo}\n` +
      `${aviso.fuente === "muestra" ? "Parecido a tu grabación" : "Confianza"}: ${pct(aviso.confianza)}\n` +
      `Desactívalo en casa: botón del panel o la palma ante la cámara.`;
    return this.enviar(texto);
  },

  // Solo al configurar: busca el chat de la última persona que ha escrito al bot (una consulta, sin quedarse escuchando)
  async buscarChat(token) {
    this.ajustes.token = token;
    const updates = await this.llamar("getUpdates", { timeout: 0 });
    const ultimo = updates.reverse().find((u) => u.message)?.message.chat;
    if (!ultimo) throw new Error("no hay mensajes: escribe algo a tu bot y vuelve a pulsar");
    return ultimo;
  },

  guardar(token, chat) {
    this.ajustes = { token, chat };
    localStorage.setItem("aviso_telegram", JSON.stringify(this.ajustes));
    this.estado(this.listo() ? "configurado" : token ? "falta el chat: escribe al bot y pulsa «Buscar mi chat»" : "sin configurar (Ajustes)");
  },
};

// Ajustes
$("#btnAjustes").addEventListener("click", () => {
  $("#tgToken").value = Telegram.ajustes.token ?? "";
  $("#tgChat").value = Telegram.ajustes.chat ?? "";
  $("#ajustes").showModal();
});
$("#btnGuardar").addEventListener("click", () => Telegram.guardar($("#tgToken").value.trim(), $("#tgChat").value.trim()));
$("#btnChat").addEventListener("click", async () => {
  const token = $("#tgToken").value.trim();
  if (!token) return Telegram.estado("primero pega el token del bot");
  try {
    const chat = await Telegram.buscarChat(token);
    $("#tgChat").value = chat.id;
    Telegram.guardar(token, String(chat.id));
    Telegram.estado(`chat encontrado: ${chat.first_name ?? chat.title ?? chat.id}. Guardado`);
    Telegram.enviar("✅ Conectado. Te avisaré aquí cuando suene algo en casa y no respondas.");
  } catch (e) {
    Telegram.estado(`no se pudo: ${e.message}`);
  }
});
$("#btnPrueba").addEventListener("click", () => Telegram.enviar("👋 Prueba: así te llegarán los avisos de casa."));
$("#btnCsv").addEventListener("click", descargarCsv);
$("#btnPantalla").addEventListener("click", () => document.documentElement.requestFullscreen?.());

// ===========================================================================
// 7. SEÑAL 1 · AUDIO: ¿qué ha sonado? (CLAP)
// Micrófono → AudioWorklet (bloques de 4096) → cola → ventanas de 3 s cada 1,5 s
// ===========================================================================
const oido = new Oido();
const F = CONFIG.audio.frecuencia;
const VENTANA = F * CONFIG.audio.ventanaSeg;
const SALTO = F * CONFIG.audio.saltoSeg;
let cola = new Float32Array(0);
let clasificando = false;

// El AudioWorklet de la práctica 4, escrito aquí para no necesitar otro fichero
const WORKLET = `
class Grabadora extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(4096); this.n = 0; }
  process(inputs) {
    const canal = inputs[0][0];
    if (canal) for (let i = 0; i < canal.length; i++) {
      this.b[this.n++] = canal[i];
      if (this.n === this.b.length) { this.port.postMessage(this.b.slice()); this.n = 0; }
    }
    return true;
  }
}
registerProcessor("grabadora", Grabadora);`;

async function empezarMicrofono() {
  const stream = await navigator.mediaDevices.getUserMedia({
    // Sin cancelación de eco ni supresión de ruido: están pensadas para la voz y se comen los pitidos
    audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const audioContext = new AudioContext({ sampleRate: F });
  await audioContext.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" })));
  const fuente = audioContext.createMediaStreamSource(stream);
  const grabadora = new AudioWorkletNode(audioContext, "grabadora");
  fuente.connect(grabadora).connect(audioContext.destination); // la grabadora no escribe salida: no suena nada
  grabadora.port.onmessage = (e) => recibirAudio(e.data);
}

function unir(a, b) {
  const c = new Float32Array(a.length + b.length);
  c.set(a);
  c.set(b, a.length);
  return c;
}

function recibirAudio(bloque) {
  document.getElementById("nivel").style.width = `${Math.min(100, energia(bloque) * 800)}%`;
  cola = unir(cola, bloque);
  if (cola.length > 2 * VENTANA) cola = cola.slice(cola.length - VENTANA); // si CLAP va lento, lo último
  if (!clasificando && cola.length >= VENTANA) {
    const ventana = cola.slice(0, VENTANA);
    cola = cola.slice(SALTO);
    clasificando = true;
    clasificar(ventana).finally(() => (clasificando = false));
  }
}

async function clasificar(ventana) {
  let porSonido = null;
  if (energia(ventana) < CONFIG.audio.energiaMin) {
    setText("oigo", "Oigo: silencio");
  } else {
    const t0 = performance.now();
    const { porSonido: ps, mejor } = puntuar(await embeddingAudio(ventana), clap.textos, clap.prototipos);
    porSonido = ps;
    const nombre = mejor.muestra ? SONIDOS[mejor.muestra.id].palabra.toLowerCase() : nombreDeEtiqueta(mejor.etiqueta);
    const valor = mejor.muestra ? mejor.muestra.parecido : mejor.score;
    setText("oigo", `Oigo: ${nombre} (${pct(valor)})`);
    setText("sModelos", `CLAP ${Math.round(performance.now() - t0)} ms/ventana`);
  }
  const { confirmados, oidos } = oido.procesar(porSonido);
  for (const o of oidos) avisador.oido(o.id, Date.now()); // los sonidos continuos siguen vivos
  for (const c of confirmados) nuevoAviso(c);
}

// ===========================================================================
// 8. SEÑAL 2 · VISIÓN: ¿hay alguien? (COCO-SSD) y ¿enseña la palma? (Hand Landmarker)
// ===========================================================================
const palma = new Palma();
let personas = [];
let manos = [];
let ultimoCoco = 0;

async function empezarCamara() {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } } });
  video.srcObject = stream;
  await video.play();
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
}

async function bucleVision() {
  try {
    await pasoVision();
  } catch (e) {
    console.error("Visión:", e); // un fotograma que falla no para el bucle
  }
  setTimeout(bucleVision, 100);
}

async function pasoVision() {
  const ahora = Date.now();
  if (ahora - ultimoCoco >= 250) {
    // 4 veces por segundo basta para saber si hay alguien
    ultimoCoco = ahora;
    const predicciones = await coco.detect(video, 10, 0.3); // minScore no por debajo de 0,2 (P1)
    personas = predicciones.filter((p) => p.class === "person" && p.score >= CONFIG.persona.umbral);
    const cambio = presencia.agregar(personas.length > 0, ahora);
    if (cambio) {
      log(cambio === "entra" ? "persona entra" : "persona sale");
      pintarAvisos();
    }
    setText("sPersona", presencia.presente ? `sí, te veo (${pct(Math.max(...personas.map((p) => p.score), 0))})` : "no veo a nadie");
    // Etiqueta sobre la cámara
    $("#badgePersona").dataset.estado = presencia.presente ? "si" : "no";
    setText("badgePersona", presencia.presente ? "Persona en la habitación" : "No hay nadie");
  }

  // La mano solo se busca si hay algo que desactivar y alguien delante (ahorra cálculo y evita Midas)
  if (avisador.activos.length > 0 && presencia.presente) {
    const resultado = hands.detectForVideo(video, performance.now());
    manos = resultado.landmarks;
    const { progreso, confirmada } = palma.actualizar(resultado.worldLandmarks, ahora);
    $("#barraPalma").style.width = `${progreso * 100}%`;
    $("#barraPalmaGrande").style.width = `${progreso * 100}%`;
    $("#palmaGrande").hidden = progreso === 0 || confirmada;
    setText("sPalma", confirmada ? "¡desactivado!" : progreso > 0 ? `mantén la palma… ${pct(progreso)}` : manos.length ? "mano vista" : "enseña la palma para desactivar");
    if (confirmada) desactivar(avisador.principal(), "palma");
  } else {
    manos = [];
    palma.actualizar([], ahora);
    $("#barraPalma").style.width = "0%";
    $("#palmaGrande").hidden = true;
    setText("sPalma", avisador.activos.length ? "acércate a la cámara" : "en espera");
  }

  dibujar();
}

function dibujar() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#34c759";
  for (const p of personas) ctx.strokeRect(...p.bbox);
  for (const mano of manos) {
    drawing.drawConnectors(mano, HandLandmarker.HAND_CONNECTIONS, { color: "#ffffff", lineWidth: 3 });
    drawing.drawLandmarks(mano, { color: "#f59e0b", radius: 4 });
  }
}

// ===========================================================================
// 9. Poner en marcha
// ===========================================================================
async function app() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("La cámara y el micrófono no están disponibles: abre la página con Live Server (localhost) o por HTTPS");
  }
  Telegram.estado(Telegram.listo() ? "configurado" : "sin configurar (Ajustes)");

  const pCoco = paso("COCO-SSD (persona)");
  const pManos = paso("Hand Landmarker (palma)");
  const pClap = paso("CLAP (sonidos)");
  await Promise.all([
    cargarCoco().then(() => pCoco.ok(), (e) => (pCoco.error(e), Promise.reject(e))),
    cargarManos().then(() => pManos.ok(), (e) => (pManos.error(e), Promise.reject(e))),
    cargarClap(pClap)
      .then(async () => {
        const n = await cargarMuestras();
        pClap.ok(n ? `${n} trozos de tus grabaciones` : "frases (aún sin grabaciones propias)");
      })
      .catch((e) => (pClap.error(e), Promise.reject(e))),
  ]);

  const btn = $("#btnEmpezar");
  btn.disabled = false;
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    document.documentElement.requestFullscreen?.().catch(() => {}); // pantalla completa (necesita el clic)
    try {
      await empezarCamara();
      await empezarMicrofono();
      await navigator.wakeLock?.request("screen").catch(() => {}); // que la pantalla no se apague
      $("#inicio").hidden = true;
      log("inicio");
      bucleVision();
    } catch (e) {
      console.error(e);
      paso("Cámara y micrófono").error(e);
      btn.disabled = false;
    }
  });
}

app().catch((e) => {
  console.error(e);
  paso("Error").error(e);
});
