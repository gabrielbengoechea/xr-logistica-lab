# Misión del ala solar: brazo BR-1 y cambio de una unidad en órbita

Es la misión grande del exterior de Artigas-1. Falló la unidad de conmutación **UCP-0417** del ala solar cenit y el ala no entrega energía. Para arreglarla hay que hacer tres cosas: preparar el trabajo desde la Cúpula con un brazo robótico, cambiar la unidad en una caminata espacial y devolver la pieza vieja para que vuelva a Tierra.

![Sitio de trabajo: brazo BR-1, plataforma de repuestos, puesto de la unidad y ala estacionada](img/mision-ala-sitio.png)

## Qué se agregó

| Pieza | Archivo | Qué hace |
|---|---|---|
| Brazo BR-1 | `js/brazo.js` | Brazo de 5 articulaciones (base, hombro, codo, muñeca y efector) con tramos de 1,05 m. Tiene cinemática inversa con el efector hacia abajo, velocidad gruesa y fina y servo por articulación con tope de aceleración. **Con carga acelera menos**: con 46 kg, la mitad de rápido que vacío, porque la inercia se nota. También tiene zona de exclusión: se frena *antes* de tocar la viga, el casco, la antena o el ala. |
| Estación robótica | `js/estacion-robotica.js` | Consola en la Cúpula con dos monitores en vivo (cámara del efector y cámara del mástil), retícula, estado del ala y botones: tomar control, velocidad fina, capturar, soltar, bloquear ala, cámara y plegar. Se maneja con los sticks o con el teclado (W/S, A/D, R/F, Q/E). |
| Mundo de la misión | `js/mision-ala.js` | Las dos unidades (46 kg cada una, con manta térmica, marco, manijas, agarre del brazo, 4 bulones cautivos, enchufe y rótulo con su serie), la secuencia de bulones con torque, el conector, el torquímetro flotante, la verificación y el cordón de seguridad. |
| Ala que se estaciona | `js/exterior.js` | Al bloquearla, la junta lleva el ala a la posición de estacionamiento (de canto a la viga) a 6°/s y recién ahí la traba. Girando, el ala barre 1,9 m alrededor del mástil: si el brazo entra en esa zona sin trabarla, se frena y lo marca como error. |
| Sitio de trabajo | `js/exterior.js` (`SITIO_ALA`) | Puesto de la unidad y soporte temporal (con guías amarillas), plataforma de repuestos (lugares de repuesto y de retorno), base del brazo fuera del barrido del ala, mazo de cables, cámara del mástil y cartel de no pisar. |
| Actividad | `js/misiones.js`, `js/debrief.js` | `ala_solar`: 15 pasos en orden obligatorio, errores que enseñan y un debrief con el porqué y la comparación con Tierra. Se habilita después de la EVA de práctica. |
| Física de lo pesado | `js/flotantes.js` | Los objetos con masa siguen a la mano con un resorte más blando (ω = 14/√(1+m/8)): una unidad de 46 kg tarda en arrancar y en frenar, y al soltarla sigue con su velocidad. En el vacío no hay brisa ni rozamiento. |

![Estación robótica en la Cúpula](img/mision-ala-estacion.png)

## Los 15 pasos

1. En la estación robótica de la Cúpula, bloqueá el ala. Se estaciona y se traba.
2. Con el brazo, capturá el repuesto UCP-0582 en la plataforma.
3. Llevá el repuesto con el brazo hasta el punto de entrega, junto al mástil.
4. Salí al exterior por la esclusa, con la llave y el inspector.
5. Aflojá los 4 bulones de la UCP-0417 con la llave.
6. Desenchufá el conector: grip durante 0,7 s con la mano vacía.
7. Sacá la UCP-0417 y dejala en el soporte temporal.
8. Tomá el repuesto del brazo.
9. Colocalo en el puesto, sobre las guías amarillas.
10. Ajustá los bulones en cruz (1-3-2-4) entre 22 y 28 N·m.
11. Enchufá el conector.
12. Verificá la unidad con el inspector.
13. Volvé a entrar por la esclusa.
14. Con el brazo, llevá la UCP-0417 al lugar de retorno de la plataforma.
15. Desbloqueá el ala y comprobá que vuelve a generar.

Cada paso cuenta solo si los anteriores ya están hechos, porque la secuencia es parte de la seguridad. Si el estudiante se adelanta, el aviso le dice qué falta.

**Errores que enseñan** (restan puntaje y quedan en la telemetría):

- desbloquear el ala con alguien afuera o sin una unidad que funcione;
- que el brazo entre en la zona de exclusión;
- ajustar fuera del orden en cruz;
- pasarse de torque;
- soltar una unidad en el vacío, porque queda colgando de su cordón;
- verificar con bulones o conector sueltos.

## Guía docente

**Duración estimada:** 20 a 45 minutos (referencia del juego: 1200 s; límite: 2700 s). *Es una estimación: no se midió con estudiantes.*

**Antes de la clase.** Conviene que el grupo ya haya hecho la EVA de práctica, porque la misión no se habilita sin ella. Una buena dinámica es de a dos: uno en la estación robótica y otro afuera, que se cambian en la segunda vuelta. Es lo que se hace en una estación real, donde el brazo lo opera otra persona.

**Conceptos para trabajar:**

- **Unidad reemplazable en órbita (ORU).** Se cambia entera y el diagnóstico se hace después. Es el mismo criterio que el cambio de módulos en una línea de producción.
- **Bloqueo y etiquetado.** No se toca nada con energía. El ala estacionada y trabada (luz roja) es el "candado".
- **Torque y secuencia en cruz.** Sirven para apretar parejo. Se puede comparar con el ajuste de las tuercas de una rueda.
- **Logística inversa y trazabilidad.** Cada unidad tiene número de serie y la que sale vuelve por un lugar de retorno definido.
- **Inercia sin peso.** En órbita la unidad no pesa, pero sus 46 kg siguen costando para arrancar y frenar, tanto en la mano como en el brazo.
- **Seguridad de máquinas.** La zona de exclusión del brazo y la zona que barre el ala son como el área de un robot industrial o de un autoelevador.

**Preguntas para el cierre:**

1. ¿Por qué se bloquea el ala antes de mover el brazo y no después?
2. ¿Qué pasaría si se ajustan los bulones uno al lado del otro en vez de en cruz?
3. ¿Qué información tiene que viajar con la unidad vieja para que en Tierra sirva?
4. ¿Por qué el brazo se mueve más lento con carga si en órbita "no pesa"?
5. ¿Dónde aparece este mismo procedimiento en un depósito o en una flota de camiones?

**Qué mirar en el panel docente:** errores por tipo (orden, sobretorque, zona de exclusión), tiempo por paso y si el estudiante preparó el brazo antes de salir. Esto último se ve en que la caminata dura poco.

## Qué es ficción y qué no

- Los valores de torque (22 a 28 N·m), la tensión del bus (160 V), la potencia del ala (11,6 kW) y la masa de la unidad (46 kg) son **valores de juego**. Están elegidos para que la tarea se pueda hacer y no son de un equipo real.
- El brazo BR-1 es mucho más chico que el Canadarm2 y su geometría es propia.
- En una estación real esto lleva un equipo y una planificación; acá lo hace una sola persona.

## Rendimiento

Mediciones en SwiftShader (render por software, sin GPU). **Sirven para comparar, no son tiempos del Quest.**

| Qué | Medición |
|---|---|
| Mallas del exterior fijo | 7 (presupuesto: 12) |
| Mallas del equipo de la misión | 16: brazo 5, cada unidad 4 (cuerpo, bulones, etiquetas y luz), conector, luz del ala y torquímetro |
| Cámara del efector (384 × 240) | 9 llamadas de dibujo, unos 35.000 triángulos por cuadro |
| Cámara del mástil (384 × 240) | 23 llamadas de dibujo, unos 38.000 triángulos por cuadro |

Los monitores se dibujan a 16 Hz, alternando (8 Hz cada cámara), y **solo con la cabeza a menos de 3 m de la consola**. Fuera de la Cúpula no cuestan nada.

Los bulones de cada unidad son una sola malla, cuyos vértices se reescriben solo cuando cambia el estado. Los números de la cruz y el rótulo comparten un mismo lienzo. Así cada unidad pasó de 11 mallas a 4.

## Pruebas

- `src/artigas1/mision-ala.test.js` (12 pruebas):
  - cinemática directa e inversa en los cuatro lugares;
  - límites y vuelta por el otro lado de la base;
  - brazo plegado fuera del barrido del ala;
  - inercia con carga y zona de exclusión;
  - bulones: aflojar, patrón en cruz, corto y sobretorque;
  - estacionamiento del ala y detección del barrido.
- `juego.py`, bloque «Misión del ala solar». La juega de punta a punta en el navegador:
  - bloqueo previo por la EVA;
  - brazo frenado con el ala girando;
  - los 15 pasos completos;
  - un error de orden y ningún choque;
  - el ala vuelve a generar.
- Todas las suites quedaron en verde:
  - vitest: 182/182;
  - `juego.py`: 318/318;
  - `fisica.py`: 41/41;
  - `vision.py`: 11/11;
  - lint y build.
