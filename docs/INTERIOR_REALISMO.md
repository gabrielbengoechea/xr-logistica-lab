# Artigas-1 WebXR: realismo del interior

Alcance: solo el recorrido web (`web-dashboard/public/artigas1`). No toca Unity, el kit de Blender ni el contrato de telemetría.

## Por qué

La auditoría integral lo marcaba: el interior se veía "de catálogo". Las paredes estaban limpias y lisas, sin velcro, sin bolsas de tela y con pocos cables a la vista. Una estación real es densa: hay cosas pegadas, atadas y guardadas en cada pared libre. Eso resta credibilidad más que la cantidad de polígonos.

## Qué se agregó

Todo sale de `js/interior.js` y se arma al cargar, después de que están puestos todos los equipos, terminales y pantallas.

| Elemento | Detalle |
|---|---|
| Velcro | Tiras y parches grises sobre las paredes libres |
| Objetos pegados | Lapiceras, marcadores, tijeras, rollos de cinta, linternas, tarjetas de procedimiento, bolsitas con cierre y sobres de comida |
| Bolsas de tela | Acolchadas, con costura, manijas, bolsillo con etiqueta y código de barras, y dos elásticos cruzados con sus ganchos. Algunas son bolsitas chicas |
| Redes elásticas | Con lo que guardan detrás (bolsitas, cinta, linterna, tarjetas) y la panza que les da el contenido |
| Mazos de cables | 3 a 5 cables de colores con precintos cada 25-35 cm, abrazaderas cada 50 cm y cajas de conexión con su luz de estado en las puntas |
| Manguera de ventilación | Corrugada, con su panza, abrazaderas y una toma en cada punta (Tacuarembó, Nodo y Colonia) |
| Laptop en brazo articulado | Una por módulo de trabajo, con la pantalla encendida, el teclado y el cable con su lazo |
| Objetos atados | Lapicera, linterna o tarjeta con un cordón a la pared; flotan y giran despacio |
| Lazos de cable sueltos | Entre dos cajas de conexión; se mecen con la ventilación |
| Hojas pegadas con cinta | Procedimientos y etiquetas de inventario con código de barras |
| Polvo | Puntos chicos y tenues que derivan a la luz |
| Uso en las paredes | Manchas suaves de 2 a 4 %, más marcadas cerca de las barandas de las esquinas (`js/materiales.js`) |

## Cómo se evita que algo atraviese a otra cosa

Antes de poner nada se mide qué parte de cada pared está libre:

1. **Grilla por pared.** Cada pared del módulo (4 caras largas, 4 chaflanes y las 2 tapas) se divide en celdas de 2,5 cm.
2. **Marcar lo ocupado.** Se marca cada celda donde hay geometría hasta 60 cm de la pared o en su nicho. Cuenta todo lo fijo del módulo: equipos, carteles, racks, barandas, terminales y pantallas del recorrido. Cuentan también las escotillas, cerradas y abiertas, y todo el recorrido de la puerta del filtro de CO₂.
3. **Cerrar huecos chicos.** Los huecos de menos de unos 20 cm se cierran, para no poner nada entre los barrotes de una reja o una red.
4. **Zonas prohibidas fijas.** El paso de las escotillas y las aberturas del Nodo (el puerto de acople y el paso a la Cúpula) nunca están libres.
5. **Ubicar.** Cada cosa busca un rectángulo libre y lo ocupa. Lo grande (bolsas, redes, manguera, laptop) además confirma que haya casco detrás.
6. **Respetar lo suelto.** Los objetos atados se ponen lejos de los objetos sueltos del juego y de las herramientas en reposo.

El armado es determinista: cada módulo queda igual en cada visita.

Bolsas, redes y laptop tienen colisión, igual que los bultos del kit.

## Costo

- **Llamadas de dibujo:** dos más por módulo (lo sólido y el polvo). Se prenden y apagan con su módulo, como el resto (`js/portales.js`).
- **Animación:** lo que se mueve se anima en el shader. La CPU no toca vértices en cada cuadro.

Medido en la PC de pruebas, sin GPU (SwiftShader, 960 × 600). **Son estimaciones para comparar antes y después, no FPS del Quest.**

| Vista | Llamadas | Triángulos | Tiempo por cuadro |
|---|---|---|---|
| Tacuarembó | 24 → 26 | 44.650 → 66.658 | 211 → 251 ms |
| Nodo | 30 → 34 | 43.086 → 66.408 | 192 → 196 ms |
| Rivera | 27 → 31 | 104.334 → 127.656 | 681 → 642 ms (ruido de medición) |
| Colonia | 20 → 22 | 62.474 → 115.518 | 329 → 347 ms |
| Carguero | 12 → 14 | 61.692 → 114.736 | 304 → 345 ms |

Todo queda lejos de lo que Meta recomienda para Quest 2: menos de 100 llamadas y 750.000 triángulos por cuadro.

**Tiempo de armado al cargar:** entre 0,45 y 0,8 s en la PC de pruebas. En el Quest se estima entre 2 y 4 veces más (**estimación sin medir**).

### Por qué no "máxima resolución"

Texturas 4K o millones de triángulos harían que el Quest 2 pierda cuadros. Eso en realidad virtual se siente como mareo. El realismo se buscó con densidad de detalle y movimiento sutil, que cuestan poco.

## Pruebas

- **Vitest:** 12 nuevas en `src/artigas1/interior.test.js`.
  - Marcos derechos y normales hacia adentro.
  - Paso de escotilla y aberturas del Nodo ocupados.
  - Una caja contra la pared ocupa su huella y una lejana no.
  - El cierre de huecos llena una reja y deja libre la pared.
  - El armado es determinista.
  - No se pone nada sobre un equipo.
  - Hay colisiones.
  - El tiempo del shader avanza.
- **`juego.py`:** 3 controles nuevos.
  - Cada módulo tiene su detalle.
  - El detalle se apaga con su módulo.
  - La animación avanza.

## Pendiente

- Mirarlo en el visor: escala de los objetos chicos y si el polvo y el movimiento de los cordones se notan sin distraer.
- Sombras de contacto reales. Hoy hay solo un oscurecimiento por vértice cerca de la pared; una sombra real necesitaría luces con sombra, que cuestan mucho en el Quest.
