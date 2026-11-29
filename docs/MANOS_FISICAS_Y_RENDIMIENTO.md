# Manos físicas, brazo sólido y menos tirones en el exterior

Esta entrega responde a lo que se vio probando la versión web:

- afuera había tirones;
- las manos atravesaban todo;
- el brazo robótico se veía hueco y se podía atravesar;
- había amarres que cruzaban objetos;
- la tapa del fondo de la estación era un disco liso con una sola antena.

## 1. Tirones en el exterior

Se encontraron tres causas. Las mediciones son en SwiftShader, sin GPU: **sirven para comparar, no son tiempos del Quest**.

| Causa | Antes | Ahora |
|---|---|---|
| **El mapa de sombra se redibujaba sin parar.** Las alas siguen al sol con un movimiento imperceptible, y cualquier cambio obligaba a rehacer el mapa, que es un pase entero de la estación. | 5 redibujos por segundo, siempre | Solo cuando el cambio se llegaría a ver: el sol cada 0,25°, y los objetos cada 1 cm y cada ~0,6°. Las alas que siguen al sol, como mucho 1 por segundo. Con todo quieto: **2 cada 10 s** (antes, unos 50). |
| **Sombreadores que se compilaban al aparecer en pantalla.** Al salir por la esclusa se compilaba el material del exterior en ese mismo cuadro. | Un cuadro de 4,3 s en SwiftShader al salir. En el Quest se nota como un tirón. | Se compilan todos al cargar, en segundo plano (`compileAsync`). El mismo cuadro bajó a 0,5 s. |
| **Lo que cuesta cada cuadro en el Quest.** | Sombra de 2048 con 5 lecturas por píxel. Cámaras de la consola a 16 Hz con solo estar cerca. Brazo consultando colisiones aunque estuviera quieto. | En el visor autónomo: mapa de 1024 y 1 lectura por píxel (el filtrado del hardware ya promedia 2 × 2). Cámaras a 12 Hz y solo con el control tomado o a menos de 1,6 m. El brazo no consulta nada si no se mueve. |

También las **alas solares** tardaban más de un minuto en orientarse cuando el sol cambiaba de golpe al salir, porque a veces daban casi media vuelta. Ahora toman el camino corto y maniobran a 6°/s hasta quedar cerca. Después siguen al sol a 2,2°/s.

## 2. Mano física

La mano que se ve ya no atraviesa las superficies. Cada cuadro va desde donde estaba hasta donde está el control en pasos de 2 cm, y en cada paso se la saca de lo que toque. La mano real puede seguir de largo, pero la dibujada **se apoya y se desliza** contra:

- las paredes, los racks, las bolsas y los equipos del interior;
- el casco y los equipos del exterior;
- el brazo robótico y las alas.

- **Palma y dedos.** La palma es una esfera de 4,2 cm y la punta de los dedos otra de 1,8 cm, que es lo primero que toca al señalar.
- **El brazo también tiene cuerpo.** Si el codo o el medio del antebrazo quedarían dentro de algo, el codo se corre hacia afuera.
- **Empujarse contra la pared.** Si apoyás la mano y seguís empujando sin agarrarte, el cuerpo se aleja, como haría un astronauta. Funciona como un resorte suave y tiene una zona muerta de 1,5 cm para que el temblor del control no mueva a nadie.
- **Agarrado de una baranda** la mano no se limita, porque ahí lo que se mueve es el cuerpo. En modo escritorio la mano se frena pero no empuja el cuerpo.

Los botones, las herramientas y el agarre usan la posición de la mano frenada. Así no se aprieta nada a través de una pared.

## 3. Brazo robótico sólido

- **Ya no se ve hueco.** Todas las piezas pasaron a ser cilindros cerrados; antes eran tubos abiertos y por las articulaciones se veía el interior. Cada articulación tiene ahora:
  - una carcasa con tapas, bridas y cubo del motor;
  - conos de entrada a los tramos;
  - una brida en la base con sus bulones.
- **Tiene cuerpo.** Cuatro cápsulas (torreta, primer tramo, segundo tramo y muñeca) que siguen al brazo en cada cuadro (`ColisionesDinamicas` en `js/colisiones.js`). El astronauta y sus manos chocan con ellas. Los objetos sueltos no, porque la unidad que lleva el brazo va pegada a su efector.
- **Las alas** también tienen una caja que gira con ellas. Antes era una caja fija en el ángulo inicial, que quedaba mal en cuanto el ala giraba.

## 4. Amarres que atravesaban objetos

- **Correa de los contenedores en los racks.** Era una caja que envolvía el contenedor y sobresalía del hueco, cruzando los estantes. Ahora es una cincha que cruza el frente de lado a lado, apenas más corta que el hueco. Floja, se separa hacia el pasillo; tensa, queda pegada.
- **Elásticos de las bolsas de tela.** Eran 5 puntos sueltos y cortaban la panza y la esquina de la bolsa. Ahora el recorrido se calcula sobre la misma forma inflada de la tela, con margen: el elástico la abraza.

## 5. Tapa del fondo (Tacuarembó)

Antes era un disco liso con una antena. Ahora tiene:

- un anillo de acople pasivo, como el CBM de la ISS, con tapa de cuatro pétalos y 16 bulones;
- un punto de agarre para el brazo con su blanco de alineación;
- costuras de paneles contra micrometeoritos;
- 5 pasamanos que se pueden agarrar;
- un rastreador estelar con parasol;
- dos reflectores, una ventila y un experimento externo con manta dorada.

Todo queda fuera de lo que barre el plato de la antena secundaria.

## Pruebas

- **vitest, 188/188.** Las 6 pruebas nuevas están en `manos-fisicas.test.js`:
  - la mano se frena en la pared;
  - la mano se desliza por la superficie;
  - agarrada de una baranda no se limita;
  - cápsulas y cajas orientadas;
  - las colisiones dinámicas apagadas no chocan;
  - empujarse con la mano.

  En `realismo-exterior.test.js` se agregó que un movimiento invisible no redibuja la sombra.
- **`juego.py`, 320/320.** El bloque nuevo «Mano física y brazo sólido» comprueba:
  - que la mano de escritorio se frena en la pared de Colonia;
  - que el cuerpo no atraviesa el brazo.
- **`fisica.py`, 41/41.**
- **`vision.py`, 11/11.** En la medición de parpadeos ahora se oculta el cable de seguridad: es una cuerda con física que se balancea con cada salto de la cabeza, o sea movimiento y no luz.
- **lint y build** en verde.

**Falta probarlo en el Quest.** Lo primero a mirar es si la mano física se siente bien, con la zona muerta y la rigidez del empuje, y si los tirones afuera desaparecieron.
