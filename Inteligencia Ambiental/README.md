# La casa escucha por ti · Grupo 1

Asistente ambiental para una **persona sorda que vive sola**: avisa de los sonidos de casa
con el color de la pantalla y por Telegram, y se desactiva con un botón o enseñando la palma
a la cámara. Telegram solo avisa: desde él no se desactiva nada.

Marcos Romo Poveda (Percepción) · Antonio de Mariano (Interacción) · Angelica Dilessey (Pruebas)

## Qué hace

| Sonido | Prioridad | Cuándo avisa |
|---|---|---|
| Alarma antiincendios | Urgente (rojo) | Siempre, si suena unos 5 s seguidos |
| Telefonillo | Alta (ámbar) | Siempre |
| Horno | Alta | Siempre |
| Ducha | Alta | Solo si la cámara **ve** a la persona (la ducha se ha quedado abierta) |
| Microondas, lavadora | Informativa (azul) | Siempre |
| Televisión, voces | Informativa | Solo si la cámara **no ve** a nadie |

- **Persona delante:** el aviso aparece en el panel izquierdo, que toma el color de la prioridad.
  Si en 30 s no lo desactiva, se le escribe por Telegram, y se repite hasta que lo haga.
- **Nadie delante:** Telegram de inmediato, y se repite (cada 15 s, 30 s o 60 s según la prioridad).
- **Desactivar:** botón del panel o enseñar la palma a la cámara durante 1 s.
- **«No era eso»:** si el aviso es un error, la persona lo cierra con el botón «No era eso» del panel.
  Queda anotado como falso aviso en el registro.
- **El sistema decide cuándo no actuar:** el aviso de la tele o las voces se cierra si la persona vuelve,
  y el de un sonido continuo (tele, voces, ducha) se cierra si deja de oírse 45 s.

## Señales y modelos (todo en el navegador)

| Señal | Modelo | Laboratorio |
|---|---|---|
| Sonidos | CLAP (`Xenova/clap-htsat-unfused`): embeddings de audio frente a frases o frente a grabaciones propias | Sesión de Transformers.js |
| Persona en la habitación | COCO-SSD | Práctica 1 |
| Palma abierta | MediaPipe Hand Landmarker | Práctica 3 |

Ni el audio ni la imagen salen del ordenador. A Telegram solo llega el texto del aviso.

## Ficheros

- `index.html`: la página (panel de avisos, cámara, ajustes).
- `style.css`: los estilos.
- `index.js`: sensores, modelos, Telegram y panel.
- `avisos.js`: la lógica sin DOM (sonidos, umbrales, cuándo avisar y cuándo escribir por Telegram).
- `audios/`: grabaciones propias de los electrodomésticos (ver `audios/LEEME.txt`).

## Cómo ejecutarlo

1. Abrir la carpeta en VS Code y `index.html` con **Live Server** (Chrome o Edge).
   La primera vez descarga unos 175 MB de modelos (CLAP 161 MB, visión 13 MB); después quedan en la caché.
2. **Ajustes → Telegram:** crear un bot con @BotFather, pegar el token, escribir al bot y pulsar
   «Buscar mi chat». El token se guarda solo en ese navegador: no lo subáis al repositorio.
3. Pulsar **Empezar** y permitir la cámara y el micrófono.
4. **Ajustes → Descargar CSV** guarda el registro para medir aciertos y falsos avisos.
