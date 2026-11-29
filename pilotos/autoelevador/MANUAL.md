# Autoelevador Academy · Manual

Simulador educativo de operación de autoelevador del **XR Logística Lab**. Se aprende a operar un autoelevador eléctrico
contrapesado de 2.500 kg (**ORIENTAL E25**, marca ficticia) en un centro de distribución: primero el equipo y sus límites,
después las maniobras, las órdenes de trabajo de un depósito, la seguridad con peatones y, al final, una evaluación con informe.
Funciona en la computadora, el celular, con mando de consola y en el **Meta Quest** (VR, sentado).

**Abrir:** <https://gabrielbengoechea.github.io/xr-logistica-lab/pilotos/autoelevador/>

## Módulos

| # | Módulo | Qué se hace | Cómo se evalúa |
|---|---|---|---|
| 1 | Escuela de operación | Componentes sobre el modelo 3D, identificación sin etiquetas, placa de capacidad y centro de carga, triángulo de estabilidad interactivo, inspección previa (con 2 fallas al azar) y principios de operación segura | Porcentaje de aciertos |
| 2 | Entrenamiento práctico | 9 ejercicios cortos: encendido y prueba operativa, aproximación, posicionamiento, introducción, elevación, transporte, descenso y retiro, almacenamiento en altura y slalom | 100 puntos |
| 3 | Operaciones logísticas | Órdenes de trabajo: recepción y control, almacenamiento por ubicación asignada (WMS), reposición desde nivel alto, preparación de pedido y despacho por orden de carga | 100 puntos |
| 4 | Seguridad operacional | Peatón en el paso de cebra, retroceso con alguien detrás, estabilidad en curvas con 925 kg, pasillo de estanterías y una carga que excede la capacidad | 100 puntos |
| 5 | Evaluación | 6 desafíos sin ayudas (primer almacenamiento, pasillo estrecho, carga delicada, depósito activo, preparación de despacho, operación integral) y el circuito del piloto original | 100 puntos e informe de competencias |

Cada escenario abre con una ficha: objetivo, contexto, pasos, restricciones, criterios de aprobación, qué procedimientos se
controlan y, en los ejercicios del módulo 2, una demostración guiada (la cámara recorre el objetivo mientras se leen los pasos;
el equipo no se maneja solo). **Conducción libre** sigue disponible desde el menú, con el monitor de seguridad activo pero sin puntaje.

## Evaluación (100 puntos)

| Categoría | Puntos | Cómo se calcula |
|---|---|---|
| Seguridad operacional | 40 | Se descuenta por infracción: leve 3, moderada 6, grave 12 |
| Precisión de maniobras | 25 | Exactitud de cada ubicación (corrimiento del centro y ángulo), menos golpes a pallets y conos |
| Cumplimiento de procedimientos | 20 | Proporción de procedimientos cumplidos entre los que se presentaron |
| Tiempo de ejecución | 15 | Completo hasta el tiempo objetivo; baja lineal hasta 0 a 2,5 veces ese tiempo |

**Se aprueba** con el escenario completo, 70 puntos o más, **ninguna infracción crítica** y al menos 20 de 40 en seguridad.
Una infracción crítica (vuelco, caída de la carga, contacto con un peatón o sobrecarga) **detiene la operación e invalida el escenario**
sin importar el puntaje, y explica qué pasó y cómo se hace bien. No hay animaciones de accidente.

Procedimientos que se controlan según el escenario: arranque con horquillas bajas, carga baja durante el traslado (85 % del recorrido
cargado), mástil inclinado hacia atrás con carga (80 %), bocina antes de cada cruce y estacionamiento seguro (horquillas al piso,
inversor en neutro y llave apagada, como pide OSHA 1910.178(m)(5)(i)).

Cada error muestra una tarjeta con **qué pasó, el riesgo, por qué es incorrecto y cómo hacerlo**, con la norma que lo fundamenta.
En los desafíos del módulo 5 la explicación aparece en el informe final. El informe se puede imprimir o guardar en PDF.
El historial queda en el navegador (`localStorage`), con un resumen por módulo, el promedio de competencias y descarga en JSON.

### Umbrales del simulador

Son parámetros pedagógicos para evaluar la conducta, no límites legales: cada depósito fija los suyos.

| Regla | Umbral | Gravedad |
|---|---|---|
| Velocidad máxima (cartel de la nave) | 10 km/h sostenido 0,8 s | Moderada |
| Pasillo de estanterías | 5 km/h | Moderada |
| Llegada al cruce peatonal | 5 km/h a menos de 3 m | Leve |
| Bocina al entrar al cruce | en los 5 s anteriores | Leve (procedimiento) |
| Peatón cruzando delante | equipo en el cruce o a menos de 1 m, en movimiento | Grave |
| Proximidad a un peatón | menos de 2 m a más de 1,4 km/h | Grave |
| Contacto con un peatón | menos de 0,45 m | Crítica |
| Carga elevada en movimiento | más de 0,50 m a más de 2 km/h | Moderada |
| Carga muy alta en movimiento | más de 1,20 m a más de 2 km/h | Grave |
| Mástil hacia adelante con carga | más de 1° a más de 2 km/h | Leve |
| Elevar con el equipo en marcha | con carga, a más de 2 km/h | Leve |
| Horquillas vacías altas | más de 0,50 m a más de 4 km/h | Leve |
| Índice de estabilidad lateral | 0,85 = giro peligroso · 1,0 = vuelco | Grave · Crítica |
| Frenada con carga elevada (más de 1 m) | más de 3 m/s² | Grave |
| Frenada con carga a más de 1,5 m sin inclinar atrás | más de 3,3 m/s² (la carga se desliza) | Crítica |
| Golpe a la estantería / estructura / pallet | a más de 2 km/h | Grave / Moderada / Moderada |
| Senda peatonal verde | invadirla en movimiento | Moderada |
| Carga mayor que la capacidad al centro de carga | al despegarla del apoyo | Crítica |

**Estabilidad (modelo simplificado, ilustrativo):** el índice lateral es la aceleración lateral de la curva (v² · tan(dirección) / distancia
entre ejes) dividida por la aceleración que haría salir la resultante del triángulo de estabilidad: g · 0,42 m / altura del centro de
gravedad combinado. La masa del equipo (4.000 kg) y las distancias son valores ilustrativos, no de un fabricante.
**Capacidad:** método del momento de OSHA (orientativo): 2.500 kg × 500 mm ÷ centro de carga. Un pallet de 1.200 mm cargado a lo largo
tiene centro a 600 mm: ≈ 2.083 kg.

### Fundamento de los contenidos de seguridad

OSHA 29 CFR 1910.178 (Powered industrial trucks): (m)(5)(i) equipo desatendido, (n)(4) bocina en cruces y carga que tapa la vista,
(n)(6) mirar en el sentido de la marcha, (q)(7) inspección diaria y el Apéndice A (estabilidad, triángulo de estabilidad, centro de carga).
OSHA eTool «Powered Industrial Trucks»: Traveling & Maneuvering, Pedestrian Traffic, Load Composition y Pre-Operation.
Los enlaces están en `src/contenido.js` y en cada tarjeta de error.

## Controles

### Computadora

<kbd>W</kbd>/<kbd>S</kbd> acelerar y frenar · <kbd>A</kbd>/<kbd>D</kbd> volante · <kbd>↑</kbd>/<kbd>↓</kbd> horquillas ·
<kbd>Q</kbd>/<kbd>E</kbd> inclinar atrás/adelante · <kbd>←</kbd>/<kbd>→</kbd> desplazador · <kbd>F</kbd> <kbd>N</kbd> <kbd>R</kbd> inversor ·
<kbd>K</kbd> llave · <kbd>X</kbd> parada · <kbd>H</kbd> bocina · <kbd>C</kbd> cámara exterior o de cabina.

En la **vista de cabina**, las palancas y el inversor también se manejan arrastrándolos con el mouse (o el dedo): al pasar por
encima se iluminan; arrastrar hacia abajo es tirar hacia vos. Con las flechas, las palancas se mueven solas para mostrar qué se comanda.

### Mando (mapeo estándar: Xbox, PlayStation y compatibles)

Gatillo derecho/izquierdo acelerador/freno · stick izquierdo volante · stick derecho horquillas y desplazador · bumpers inclinar ·
A inversor · B llave · X parada · Y bocina · Select cámara.

### Meta Quest

| Control | Acción |
|---|---|
| Gatillo derecho / izquierdo | Acelerador / freno |
| Grip sobre la perilla del volante | Girar el volante con la mano (también: stick izquierdo ← →) |
| Grip sobre una palanca de la consola (derecha) | Tirar hacia vos o empujar. Roja: subir / bajar. Amarilla: inclinar atrás / adelante. Celeste: desplazador lateral. Cuanto más la movés, más rápido; al soltar vuelve al centro |
| Grip sobre el inversor (a la izquierda del volante) | Empujar: Adelante · centro: Neutro · tirar: Reversa |
| Presionar el stick derecho | Bocina |
| A | Inversor: Adelante → Neutro → Reversa |
| B o grip en la llave | Encender / apagar |
| X o grip en el hongo rojo | Parada de emergencia |
| Y | Recentrar la vista en el asiento |

Las horquillas y el mástil **solo se mueven con las palancas**, como en el equipo real: los sticks no comandan la hidráulica.
Al acercar la mano, la pieza que vas a agarrar se ilumina en azul y el control vibra; cada palanca vibra al llegar al tope.

El escenario se elige en el menú (computadora o celular del visor) y después se entra en VR. Adentro, la visera del techo muestra el
paso actual y los avisos; la pantalla del tablero, velocidad, altura, inversor y el estado de seguridad. Al terminar o ante una
infracción crítica, el escenario se reinicia solo a los 9 s y el informe queda guardado para verlo afuera.

### Celular

Botones de acelerador, freno, volante, horquillas, inclinación hacia atrás y bocina; inversor, llave y parada en el panel.

### Dirección, espejos y marcha

- **Dirección:** volante de 4 vueltas de tope a tope (±2 vueltas) y ruedas traseras a 75° como máximo. Las ruedas siguen al volante
  a 1,1 rad/s como máximo, como una dirección hidráulica: no pegan el giro de golpe. Con la mano en la VR el volante queda donde lo
  dejás. Con teclado, mando o stick el volante vuelve al centro al soltar y, a velocidad máxima, el tope que se pide baja al 65 %
  (es una ayuda para el teclado, no un límite físico).
- **Espejos:** reflejan de verdad. Cada uno se dibuja desde tu ojo reflejado en su plano, así que el reflejo cambia al mover la cabeza.
  Los laterales son levemente convexos y el central, convexo. Se actualiza uno por cuadro, en rueda.
- **Marcha:** además de la pantalla del tablero (que queda detrás del volante), hay una pantalla en el parante derecho del techo con
  la marcha (F, N, R), la velocidad y la altura de las horquillas. En la VR la marcha también aparece grande en la visera.

### Apariencia y calidad gráfica

- **Luz:** cenital fría de lucernarios con sombras suaves, focos bajo seis luminarias (estanterías, retiro, despacho e inicio),
  luminarias y lucernarios encendidos, y reflejos tomados del propio depósito (el entorno se captura al cargar).
- **Luces del equipo, siempre ligadas a lo que pasa:** faros de trabajo con la llave, baliza ámbar intermitente con el equipo
  encendido, luces de freno al frenar, luces de reversa y el punto azul de advertencia en el piso detrás del equipo en marcha atrás.
- **Depósito:** almacenaje en bloque con film stretch, un rack selectivo lateral cargado, protectores de puntales, extintores con
  cartel, bolardos y semáforo en el portón, zona de carga demarcada, flechas de circulación, huellas de rodado y un cartel colgante
  del pasillo. Las cargas nuevas usan la misma geometría y los mismos materiales PBR del modelo. El rack lateral, el almacenaje y los
  bolardos son sólidos (el rack cuenta como estantería al golpearlo).
- **Cámara exterior:** si no la movés, se acomoda sola detrás del equipo cuando avanza; no atraviesa paredes, estanterías ni el
  almacenaje; pasa suave entre cabina y exterior; tiembla un instante al chocar (nunca en la VR).
- **Panel de instrumentos:** velocímetro con el límite de 10 km/h, altura de horquillas, inclinación del mástil, carga en kg y en
  porcentaje de la capacidad a 600 mm, estado de seguridad y objetivo; se marca en rojo ante un golpe.
- **Calidad gráfica** (Configuración): *Automática* elige Alta en la computadora y Media en el celular. Alta: sombras de 2048 y focos.
  Media: sombras de 1024, sin focos. Baja: sin sombras. En la VR se usa Media con la sombra actualizada un cuadro sí y uno no.

## Tomar y dejar un pallet

1. Horquillas abajo (o a la altura del nivel), de frente al lado de 80 cm del pallet.
2. Entrar despacio hasta que las palas queden dentro de los huecos; corregir con el desplazador lateral.
3. Subir: cuando las palas tocan el tablero, el pallet queda tomado. Despegarlo unos 15 cm e inclinar hacia atrás.
4. Ubicarlo sobre la zona o el nivel, nivelar el mástil y bajar; cuando se apoya, salir en reversa.

## Arquitectura

Sin compilación: HTML y módulos ES con three.js r186 desde jsDelivr (mapa de importación en `index.html`).

| Archivo | Responsabilidad |
|---|---|
| `index.html` | Interfaz: menú, panel, tarjetas de error, fichas, informe, historial, configuración y controles |
| `juego.js` | Motor: render, modelos, física del vehículo con masa, mástil, choques, pallets, conos, espejos, entradas (teclado, táctil, mando, Quest), cámaras y VR. Emite eventos (`choque`, `tomar`, `despegar`, `apoyar`, `cono`, `bocina`, `inversion`) y expone una API para la Academy |
| `src/academia.js` | Controlador: menú, escenarios, pasos, procedimientos, monitor de seguridad, retroalimentación, críticas, informe e historial |
| `src/escenarios.js` | Configuración de módulos y escenarios (datos): condiciones iniciales, pasos, restricciones, criterios y tiempos |
| `src/contenido.js` | Contenidos pedagógicos (datos): componentes, reglas con qué/riesgo/por qué/cómo y fuente, inspección, equipo y estabilidad |
| `src/evaluacion.js` | Motor de puntaje reutilizable (lógica pura) |
| `src/seguridad.js` | Monitor de seguridad (lógica pura): recibe una foto del estado y devuelve infracciones, procedimientos y el semáforo |
| `src/escuela.js` | Módulo 1: puntos sobre el modelo, cuestionarios, placa, triángulo de estabilidad e inspección |
| `src/peatones.js` | Peatones con chaleco y paso de cebra |
| `src/ambiente.js` | Luz, sombras, entorno reflejado, materiales, niveles de calidad y equipamiento del depósito (instancias) |
| `src/equipo.js` | Faros, baliza, luces de freno y reversa y punto azul del autoelevador, ligados a su estado |
| `src/sonido.js` | Sonido sintetizado (Web Audio): motor, bomba hidráulica, bocina, alarma de retroceso y alertas |
| `src/historial.js` | Historial en `localStorage` |

Para agregar un escenario alcanza con sumar un objeto a `ESCENARIOS` en `src/escenarios.js`. Tipos de paso: `liberarParada`, `llave`,
`probarHidraulica`, `inversor`, `probarFrenos`, `bocina`, `arranque`, `slalom`, `aproximar`, `posicionar`, `insertar`, `tomar`,
`elevarTraslado`, `llevarA`, `dejarZona`, `dejarSlot`, `dejarNivel`, `retirar`, `pasarPor`, `reportarSobrecarga` y `estacionar`.
Condiciones iniciales: `conos`, `peatones` (rutas), `cruce`, `masas`, `colocar` (pallets en ubicaciones o posiciones), `restricciones`
(`velMaxCargaKmh`, `frenadaMax`) y `vehiculo` (`spawn`, `pos`/`yaw`, `frente`, `insertado`, `cargando`, `horquilla`, `desplazador`, `encendido`, `parada`).

## Ejecutar y probar

```bash
(cd pilotos && python3 -m http.server 8766 &)      # http://localhost:8766/autoelevador/  (?debug expone window.__ae)
node pilotos/autoelevador/pruebas/logica.mjs        # 26 pruebas de puntaje, seguridad, contenidos y escenarios contra el modelo
pip install playwright && python3 pilotos/autoelevador/pruebas/navegador.py   # pruebas en Chrome sobre el depósito real
```

`navegador.py` acepta `THREE_DIR` (paquete npm de three@0.186.0 para correr sin internet) y `CAPTURAS` (carpeta para capturas de
escritorio y celular). La carpeta `pruebas/` no se publica en el sitio.

## Limitaciones conocidas

- **Sin rampas, camión ni intersección ciega:** el depósito del modelo no los tiene. Rampas y pendientes se enseñan en la Escuela
  (principios), no en la práctica; la «recepción» usa la fila de pallets como andén.
- **Física simplificada:** cinemática con masa (aceleración y frenado), sin cuerpos rígidos. El vuelco y la caída de la carga se
  detectan con un modelo de estabilidad ilustrativo y detienen la operación; no se simulan.
- **Tiempos objetivo** estimados: hay que calibrarlos con estudiantes.
- **VR:** el menú, las fichas y el informe son de la pantalla; en el visor se ve el paso actual y los avisos. Probado en el código y en
  Chrome sin visor; falta probarlo en un Meta Quest real.
- **Sin conexión:** three.js se carga desde jsDelivr; en una jornada sin internet hay que servirlo localmente.
- **Historial local:** queda en cada navegador; todavía no se envía al backend ni al panel docente.

## Mejoras pendientes

- Telemetría de cada escenario al backend (contrato de datos) y vista en el panel docente.
- Menú dentro de la VR y elección de escenario sin salir del visor.
- Rampa, camión en el andén y un cruce ciego con espejo convexo en el modelo del depósito (Blender).
- Otros autoelevadores en circulación y más peatones con rutas variadas.
- Distintos centros de carga por tipo de carga y efecto de la batería en el rendimiento.
- three.js incluido en el repositorio para usar sin internet.

## Archivos para Unity, Unreal y Blender

| Archivo | Contenido |
|---|---|
| `modelo/Autoelevador.glb` · `.fbx` | Autoelevador, 18.718 triángulos, jerarquía y pivotes; el `.fbx` incluye `UCX_*` |
| `modelo/Deposito.glb` · `.fbx` | Nave, estanterías, pallets, cargas y conos, 9.486 triángulos; nodos de juego y `extras` |
| `modelo/*_web.glb` | Igual, con texturas WebP (para WebXR) |
| `fuente/Autoelevador_Deposito.blend` | Escena de Blender |
| `fuente/texturas/` | `Atlas_Forklift_PBR_*` y `Atlas_Environment_PBR_*`: BaseColor, Normal (OpenGL), ORM, Metallic, Roughness, AO |
| `fuente/*.py` | Scripts que generan todo: `blender -b -P build_autoelevador.py -- --out ./salida` |

### Jerarquía del autoelevador

```
Forklift_Root (suelo, mitad del eje delantero)
├ Chassis ─ Mirror_Left · Mirror_Right · Mirror_Center (materiales M_Mirror_*, UV 0..1 para render-to-texture)
├ Mast_Outer_Stage (inclinación: X local)
│ └ Mast_Inner_Stage (elevación: Z local)
│   └ Fork_Carriage (elevación libre: Z local · desplazamiento: X local)
│     ├ Fork_Left · Fork_Right (separación: X local)
├ Wheel_Front_Left · Wheel_Front_Right (giro: X local)
├ Rear_Axle ─ Steer_Knuckle_Left/Right (dirección: Z local) ─ Wheel_Rear_Left/Right
├ Steering_Wheel (eje de la columna: Z local) ─ Spinner_Knob
├ Lever_Lift · Lever_Tilt · Lever_Sideshift · Pedal_Accel · Pedal_Brake · Shuttle_Switch (bisagra: X local)
├ Key_Ignition (Z local a lo largo de la llave) · Emergency_Stop (Z local: se hunde)
```

Los ejes son los de Blender (Z arriba). En glTF el Z local de cada pieza pasa a ser su **Y local**.
Colisiones: `UCX_Fork_Left`, `UCX_Fork_Right` (cajas exactas de las palas), `UCX_Chassis` (casco convexo), `UCX_Wheels`.

Marcas, empresas y cargas son genéricas e ilustrativas. Ver también [`AUDITORIA.md`](AUDITORIA.md).
