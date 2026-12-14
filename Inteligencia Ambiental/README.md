# La casa escucha por ti

Hackathon de Inteligencia Ambiental · Grupo 1
Marcos Romo Poveda · Antonio de Mariano · Angelica Dilessey

## De qué va

Un asistente ambiental para una **persona sorda que vive sola**. Escucha los sonidos de casa y le avisa
de qué ha sonado y de lo urgente que es, con el color de la pantalla y por Telegram.

Todo funciona en el navegador: ni el audio ni la imagen salen del ordenador. A Telegram solo llega el texto del aviso.

## Qué sonidos detecta

| Sonido | Prioridad |
|---|---|
| Alarma de incendio | Urgente (rojo) |
| Telefonillo, horno | Alta (ámbar) |
| Ducha abierta (solo si la persona está delante) | Alta (ámbar) |
| Microondas, lavadora | Informativa (azul) |

## Cómo funciona

1. **El micrófono escucha** y CLAP compara lo que oye con nuestras grabaciones de cada aparato.
2. **La cámara mira** con COCO-SSD si hay alguien en la habitación.
3. **Si la persona está delante,** el aviso aparece en pantalla. Si no lo desactiva en 30 s, le llega un Telegram.
4. **Si no hay nadie,** el Telegram le llega al momento, y se repite hasta que lo desactive.
5. **Para desactivarlo:** el botón **Desactivar** o enseñar la **palma** a la cámara durante 1 segundo.
   Si el aviso es un error, el botón **No era eso** lo anota como falso aviso.

## Modelos

- **CLAP** (Transformers.js): reconoce los sonidos.
- **COCO-SSD** (TensorFlow.js): detecta si hay una persona.
- **Hand Landmarker** (MediaPipe): detecta la palma abierta.

## Cómo ejecutarlo

1. Abrir la carpeta en VS Code y abrir `index.html` con **Live Server** (Chrome o Edge).
2. Esperar a que carguen los modelos (la primera vez, unos 175 MB) y pulsar **Empezar**.
3. Permitir la cámara y el micrófono.
4. Para Telegram: **Ajustes**, pegar el token del bot (creado con @BotFather), escribir al bot y pulsar **Buscar mi chat**.

## Ficheros

- `index.html` y `style.css`: la página.
- `index.js`: cámara, micrófono, modelos y Telegram.
- `avisos.js`: los sonidos y las reglas para avisar.
- `audios/`: nuestras grabaciones de cada aparato.
