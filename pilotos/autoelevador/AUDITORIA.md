# Autoelevador Academy · Auditoría técnica, plan y validación

Auditoría del piloto `pilotos/autoelevador/` tal como estaba en `main` (merge del PR #32), plan de evolución y lo que se implementó.
En cada hallazgo se indica cómo se obtuvo: **[ejecutado]** en Chrome sin interfaz (Playwright, WebGL por software) o **[código]** por
lectura del código y de los modelos. Nada de lo marcado [código] se probó en un dispositivo real.

## 1. Estado inicial

| Área | Qué había |
|---|---|
| Tecnología | Una página HTML con three.js r186 desde jsDelivr (mapa de importación), sin compilación. PWA con manifiesto. |
| Código | `juego.js` de 882 líneas: render, física, entradas, tareas e interfaz en un solo módulo. Sin pruebas. |
| Modelos | `Autoelevador_web.glb` (2,0 MB, 27 nodos con pivotes) y `Deposito_web.glb` (2,6 MB, 57 nodos con `extras` de juego: 12 pallets con masa y carga, 5 conos, 3 zonas, 24 ubicaciones de estantería, punto de inicio). Generados con scripts de Blender en `fuente/`. Texturas WebP. |
| Física | Cinemática propia: modelo de bicicleta con dirección trasera (radio del eje delantero ≈ 0,39 m a tope), aceleración 1,5 m/s², frenado 4,5 m/s², 3 m/s adelante y 2 m/s atrás, −25 % con carga. Sin efecto de la masa. Sin motor de física. |
| Choques | Cajas orientadas en planta con altura (SAT): paredes, puntales y largueros, pallets, horquillas y carga. Ante un choque el equipo se detiene. |
| Cargas | Detección de las palas dentro de los huecos, toma al tocar el tablero, apoyo en piso o largueros, inclinación y desplazador lateral funcionales. |
| Cámaras | Exterior que sigue al equipo (órbita) y de cabina; en VR, asiento con recentrado. |
| VR | WebXR `immersive-vr`: gatillos, agarre del volante y de las palancas con la mano, botones, vibración, visera con la tarea, espejos con cámaras a textura. |
| Interfaz | Estilo Liquid Glass: panel de tarea y estado, avisos, manual, botones táctiles. |
| Evaluación | 6 tareas en secuencia; se contaban tiempo, choques a más de 2 km/h y conos. Sin puntaje, informe ni historial. |

## 2. Fortalezas

- Modelos bien preparados para juego: jerarquía con pivotes reales, nodos de juego y datos en `extras`, versiones web livianas.
- La manipulación de pallets es geométrica (palas en los huecos), no un «imán»: obliga a alinear, ajustar altura y usar el desplazador.
- Dirección trasera correcta: la cola barre hacia afuera, como en un contrapesado real.
- VR con agarre del volante y palancas: una base muy buena para la experiencia inmersiva.
- Sin compilación ni dependencias locales: se publica tal cual en GitHub Pages.

## 3. Problemas detectados

| # | Problema | Cómo se detectó | Estado |
|---|---|---|---|
| 1 | Advertencia de WebGL «Feedback loop formed between Framebuffer and active Texture»: los espejos se dibujaban dentro de su propia textura | [ejecutado] consola de Chrome | Corregido |
| 2 | `THREE.Clock` obsoleto en r186 | [ejecutado] consola | Corregido (`THREE.Timer`) |
| 3 | La masa de la carga (en `extras`) no influía en aceleración ni frenado | [código] | Corregido |
| 4 | La pila de pallets vacíos tenía una caja fija además de sus pallets: no se podía mover | [código] | Corregido |
| 5 | Las columnas de la nave no tenían colisión | [código] | Corregido |
| 6 | Tecla <kbd>G</kbd> que toma o suelta un pallet al instante, activa para cualquier usuario | [código] | Solo con `?debug` |
| 7 | El cartel de 10 km/h y la senda peatonal del modelo no tenían ninguna regla detrás | [código] | Corregido |
| 8 | Tareas dentro del motor, sin configuración, sin persistencia ni informe | [código] | Corregido |
| 9 | En el celular el panel quedaba debajo de los botones táctiles | [código] | Corregido (panel arriba) |
| 10 | Sin bocina, sin sonido y sin mando de consola fuera de la VR | [código] | Corregido |
| 11 | La cámara exterior podía salir de la nave y mostrar las paredes por fuera | [ejecutado] captura | Corregido |

## 4. Funcionalidades que faltaban (respecto del pedido)

Menú y módulos, contenidos de seguridad fundamentados, monitor de seguridad, peatones, puntaje sobre 100, infracciones críticas,
retroalimentación con qué/riesgo/por qué/cómo, informe de competencias, historial, escenarios configurables y desafíos.
Todo esto se implementó (ver 6). Quedan pendientes las rampas, el camión y el cruce ciego, porque el modelo del depósito no los tiene.

## 5. Riesgos técnicos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| three.js desde un CDN: sin internet en una jornada, no carga | Alto en eventos | Pendiente: servir three.js desde el repositorio |
| Rendimiento en celulares de gama baja y en el Quest no medido | Medio | Pendiente: medir FPS en dispositivos reales; los agregados (peatones, sonido, interfaz) son livianos |
| VR sin probar en visor en esta etapa | Medio | El código de VR del piloto se conservó; se agregaron la bocina y el reinicio automático. Probar en un Quest |
| Física simplificada podría enseñar algo engañoso | Medio | El vuelco y la caída se detectan con un modelo explicado como ilustrativo y detienen la operación; los umbrales están documentados como parámetros del simulador |
| Historial solo en `localStorage` | Bajo | Descarga en JSON; integración con el backend como mejora pendiente |

## 6. Plan e implementación

**Arquitectura objetivo:** motor (`juego.js`) separado de la lógica pura (puntaje y seguridad), de los contenidos y de la
configuración de escenarios, conectados por eventos y una API. Sin cambiar de tecnología: se mantuvieron three.js r186, WebXR, los
modelos y el estilo Liquid Glass. No se eliminó ningún modelo ni recurso; las 6 tareas originales siguen como «Circuito del piloto
original» y la conducción libre sigue en el menú.

| Prioridad | Mejora | Impacto | Complejidad | Hecho |
|---|---|---|---|---|
| 1 | Correcciones 1, 2, 4, 5, 6 y 11 | Alto | Baja | Sí |
| 2 | Puntaje sobre 100, críticas que invalidan, informe e historial | Alto | Media | Sí |
| 3 | Monitor de seguridad con retroalimentación contextual y fuentes OSHA | Alto | Media | Sí |
| 4 | Menú, 5 módulos y 32 actividades configurables | Alto | Media | Sí |
| 5 | Física con masa y aceleraciones medidas (frenado, curva) | Alto | Baja | Sí |
| 6 | Peatones y paso de cebra | Alto | Media | Sí |
| 7 | Escuela: componentes en 3D, placa, triángulo, inspección | Alto | Media | Sí |
| 8 | Sonido, bocina y mando | Medio | Baja | Sí |
| 9 | Telemetría al backend y panel docente | Alto | Media | Pendiente |
| 10 | Menú dentro de la VR | Medio | Media | Pendiente |
| 11 | Rampa, camión y cruce ciego en el modelo | Medio | Alta | Pendiente |

## 7. Validación

**Ejecutado:**

- `node pruebas/logica.mjs`: 26 pruebas (capacidad y centro de carga, estabilidad, puntaje, críticas, procedimientos, tiempo, monitor
  de seguridad, y que todos los escenarios usen pallets, ubicaciones y zonas que existen en el modelo).
- `python3 pruebas/navegador.py` en Chrome sin interfaz con WebGL por software, sobre el depósito y el autoelevador reales:
  45 comprobaciones: arranque y menú; física (3 m/s, frenado en 1,2 m desde 3 m/s vacío, −25 % de velocidad con 925 kg y frenado más largo, radio de giro
  0,40 m, elevación máxima 3,46 m, inclinación limitada, sin hidráulica con la llave apagada); introducción de horquillas sin mover el
  pallet, toma, altura de traslado, apoyo en la Zona A, retiro y almacenamiento en el larguero de 1,512 m; exceso de velocidad con su
  tarjeta, golpe a la estantería, carga alta en movimiento, vuelco, sobrecarga, reporte de carga excedida, peatón (conducta incorrecta y
  correcta en el cruce), estacionamiento; Escuela (15 puntos sobre el modelo, ficha, placa, triángulo, inspección); consola sin errores.
- Capturas de escritorio (1280 × 800) y celular (390 × 844) del menú, un escenario, una tarjeta de error, la Escuela, el triángulo de
  estabilidad y un informe.
- Pruebas del backend que publican el sitio (`test_exportar_sitio.py`, `test_models.py`).

**No ejecutado (pendiente):** Meta Quest real, celulares reales, mando físico, medición de FPS en dispositivos y prueba con estudiantes
(calibrar los tiempos objetivo y la dificultad).

## 8. Ajustes después de la prueba con estudiantes

| Problema reportado | Causa encontrada | Cambio |
|---|---|---|
| Los espejos no funcionaban como espejos | Eran cámaras fijas mirando hacia atrás: la imagen no dependía de la cabeza del conductor; el izquierdo además salía negro y el central del modelo estaba orientado hacia el techo | Reflejo real desde el ojo reflejado en el plano de cada espejo, con frustum fuera de eje y la imagen pegada con las UV del espejo; espejos reorientados hacia atrás; laterales levemente convexos y central convexo |
| La marcha no se veía | La pantalla del tablero queda detrás del aro y el centro del volante | Pantalla nueva en el parante derecho del techo (marcha, velocidad y altura) y la marcha grande en la visera de la VR |
| Las horquillas se manejaban con los sticks | En la VR los sticks también comandaban la hidráulica; el agarre de las palancas era chico y sin indicación. Además, tirar la palanca amarilla inclinaba hacia adelante (error del piloto original) | Hidráulica solo con las palancas en la VR; punto de agarre en la perilla, resaltado azul y vibración al acercar la mano; la palanca sigue el ángulo de la mano, con zona muerta, respuesta progresiva y resorte al centro; tirar la amarilla inclina hacia atrás; el inversor también se agarra; en la cabina de escritorio, palancas e inversor se arrastran con el mouse |
| Giro muy brusco, «derrapando» | El volante llegaba a tope en 2 s con teclado y las ruedas lo seguían al instante: a velocidad el equipo giraba sobre sí mismo | Volante de 4 vueltas de tope a tope; ruedas limitadas a 1,1 rad/s (dirección hidráulica); con teclado o stick el volante vuelve al centro y, a velocidad máxima, el tope pedido baja al 65 % |

Verificado en Chrome (65 comprobaciones): el reflejo de puntos de prueba coincide con la geometría del espejo desde el ojo (error menor
a 0,001 en coordenadas de pantalla), el reflejo cambia al mover la cabeza, cada palanca mueve lo que corresponde y vuelve al centro,
el inversor cambia de marcha con la mano, la pantalla de marcha mira al conductor, el arrastre real con el mouse sube las horquillas y
las limitaciones de la dirección. **Falta probarlo de nuevo en el Meta Quest** con estudiantes.

## 9. Evolución gráfica

### Diagnóstico visual (medido en la versión de `main` antes del cambio)

| Aspecto | Estado | Efecto |
|---|---|---|
| Motor | three.js r186 con WebGL y WebXR, sin compilación; modelos generados con scripts de Blender (`fuente/`) | Sin restricciones de motor; los modelos se pueden ampliar desde código |
| Sombras | Desactivadas | Objetos «flotando», sin volumen |
| Luces | Hemisférica fuerte (1,15) y una direccional | Iluminación plana |
| Reflejos | Entorno genérico (`RoomEnvironment` de three.js) | El metal y la pintura no reflejan el depósito |
| Materiales | Un material PBR por atlas (2048 × 2048: color, normal, ORM, AO), filtrado anisotrópico en 1 | El piso se ve borroso en ángulo rasante |
| Luminarias | Sin emisión | El techo no explica de dónde viene la luz |
| Escenario | 4 módulos de estantería, 12 pallets, 3 zonas | Nave vacía: falta escala y uso |
| Detalle del equipo | El modelo ya tenía cadenas, mangueras, cilindros, faros, baliza y luz azul, pero sin luz propia | Detalle desaprovechado |
| Rendimiento | 48 draw calls y 25 mil triángulos en la vista de cabina | Mucho margen en computadora |
| Cámara del menú | Fuera de la nave, mirando la pared por fuera | Primera impresión mala (corregido) |

### Lo que se hizo

| Área | Cambio |
|---|---|
| Luz y sombras | Luz cenital fría de lucernarios con sombras PCF (2048 en calidad alta), hemisférica baja, focos sin sombra bajo seis luminarias, niebla muy leve para la profundidad; tone mapping ACES (comparado con Neutral y AgX, fue el de mejor contraste y color) |
| Reflejos | Entorno capturado del propio depósito con PMREM al cargar |
| Materiales | Filtrado anisotrópico x8 en todos los mapas PBR; intensidad de reflejo ajustada para equipo y depósito; film stretch físico (transparente con clearcoat) |
| Techo | Luminarias y lucernarios emisivos (instancias) |
| Depósito | Almacenaje en bloque (16 unidades con film), rack selectivo lateral cargado (2 módulos, 3 niveles), protectores de puntales, extintores con cartel, bolardos y semáforo en el portón, zona de carga, flechas de circulación, huellas de rodado, cartel colgante del pasillo. Las cargas reutilizan geometría y materiales PBR del modelo con `InstancedMesh` |
| Equipo | Faros con foco, baliza intermitente, luces de freno, de reversa y de trabajo trasera, punto azul en el piso; todo ligado al estado (llave, freno, marcha) |
| Cámara | Seguimiento suave detrás del equipo, sin atravesar estructuras, transición entre cabina y exterior, temblor breve al chocar (no en VR); cámara del menú dentro de la nave |
| HUD | Panel de instrumentos oscuro: velocímetro con el límite, altura, inclinación del mástil, carga y porcentaje de capacidad, seguridad y objetivo; marca de golpe |
| Calidad | Selector Automática, Alta, Media y Baja; en VR, calidad media con la sombra cada dos cuadros |

### Resultados medidos

- Vista de cabina: de 48 a 113 draw calls y de 25 mil a 65 mil triángulos (sigue siendo una escena liviana para una computadora).
- Pruebas: 26 de lógica y 80 comprobaciones en Chrome (15 nuevas de la capa visual: niveles de calidad, entorno reflejado, luces del
  equipo según su estado, colisión del rack nuevo, cámara que no atraviesa el almacenaje y panel de instrumentos), consola sin errores.
- Capturas antes y después con cámaras fijas (vista general, equipo, estantería, piso y muelle, cabina).

### Pendiente

- **Medir FPS en el Meta Quest y en celulares.** En Chrome sin interfaz la GPU es por software y no sirve para medir.
- **Geometría base del equipo y del depósito:** sigue siendo la de los scripts de Blender. Una próxima etapa puede sumar ahí dibujo de
  neumáticos, tornillería y desgaste en las texturas (y regenerar los `.glb` con `build_autoelevador.py`).
- Cadenas que se desplazan al elevar (hoy son parte del mástil interior y suben con él), oclusión ambiental en tiempo real (no se
  agregó porque el posprocesado no funciona en WebXR y cuesta en el Quest) y texturas KTX2 comprimidas para bajar memoria.
