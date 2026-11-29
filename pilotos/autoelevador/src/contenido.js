// Contenidos pedagógicos de Autoelevador Academy: componentes, reglas de seguridad, inspección previa y equipo.
// Solo datos: sin three.js ni DOM, para poder revisarlos, traducirlos o probarlos por separado.
//
// Fuentes de las reglas (OSHA, Departamento de Trabajo de EE. UU.):
//   29 CFR 1910.178 «Powered industrial trucks», en especial (m)(5)(i), (n)(4), (n)(6), (n)(10) y (q)(7), y su Apéndice A.
//   OSHA eTool «Powered Industrial Trucks»: Traveling & Maneuvering, Pedestrian Traffic, Load Composition y Pre-Operation.
// Los umbrales numéricos (km/h, metros, grados) son parámetros del simulador para evaluar la conducta, no límites legales;
// cada depósito fija los suyos (la nave del juego tiene un cartel de 10 km/h).

export const FUENTES = {
  n4: { cita: 'OSHA 29 CFR 1910.178(n)(4)', url: 'https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.178' },
  n6: { cita: 'OSHA 29 CFR 1910.178(n)(6)', url: 'https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.178' },
  m5: { cita: 'OSHA 29 CFR 1910.178(m)(5)(i)', url: 'https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.178' },
  q7: { cita: 'OSHA 29 CFR 1910.178(q)(7)', url: 'https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.178' },
  apA: { cita: 'OSHA 1910.178, Apéndice A (estabilidad)', url: 'https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.178AppA' },
  peat: { cita: 'OSHA eTool · Pedestrian Traffic', url: 'https://www.osha.gov/etools/powered-industrial-trucks/workplace/pedestrian-traffic' },
  trav: { cita: 'OSHA eTool · Traveling & Maneuvering', url: 'https://www.osha.gov/etools/powered-industrial-trucks/operating-forklift/traveling-maneuvering' },
  carga: { cita: 'OSHA eTool · Load Composition', url: 'https://www.osha.gov/etools/powered-industrial-trucks/load-handling/load-composition' },
  pre: { cita: 'OSHA eTool · Pre-Operation', url: 'https://www.osha.gov/etools/powered-industrial-trucks/operating-forklift/pre-operation' },
  cartel: { cita: 'Cartel de la nave: velocidad máxima 10 km/h', url: null },
};

/* ---------------------------------------------------------------------------------------------
   Equipo ficticio ORIENTAL E25. Los valores marcados como ilustrativos no son de un fabricante real.
   --------------------------------------------------------------------------------------------- */
export const EQUIPO = {
  nombre: 'ORIENTAL E25 (marca ficticia)',
  capacidadKg: 2500,          // placa del equipo ficticio
  centroCargaM: 0.5,          // centro de carga nominal de la placa
  alturaMaxM: 3.4,            // carrera del carro + mástil del modelo 3D
  masaEquipoKg: 4000,         // ilustrativo: orden de magnitud de un contrapesado eléctrico de 2,5 t
  // Modelo simplificado de estabilidad (ilustrativo, para enseñar el concepto; no sirve para calcular cargas reales)
  cgEquipoAltoM: 0.70,        // altura del centro de gravedad del equipo sin carga
  cgEquipoAtrasM: 0.79,       // distancia del CG del equipo detrás del eje delantero
  talonHorquillaM: 0.45,      // del eje delantero a la cara vertical de las horquillas
  medioAnchoTrianguloM: 0.42, // distancia típica del CG al lado del triángulo de estabilidad
  ejeDelanteroTrochaM: 1.0,   // ancho entre ruedas delanteras
  distanciaEjesM: 1.45,
};

/** Capacidad orientativa a otro centro de carga, con el método del momento de OSHA (solo como guía). */
export function capacidadACentro(centroM, eq = EQUIPO) {
  if (centroM <= 0) return eq.capacidadKg;
  return Math.min(eq.capacidadKg, (eq.capacidadKg * eq.centroCargaM) / centroM);
}

/** Centro de gravedad combinado (modelo simplificado): x>0 adelante del eje delantero, y = altura. */
export function cgCombinado({ cargaKg = 0, alturaHorquillaM = 0, altoCargaM = 1, centroCargaM = 0.6, aLat = 0 }, eq = EQUIPO) {
  const mt = eq.masaEquipoKg, ml = Math.max(0, cargaKg), m = mt + ml;
  const xL = eq.talonHorquillaM + centroCargaM;
  const yL = alturaHorquillaM + altoCargaM / 2;
  const x = (ml * xL - mt * eq.cgEquipoAtrasM) / m;
  const y = (mt * eq.cgEquipoAltoM + ml * yL) / m;
  // la aceleración lateral inclina la resultante: corrimiento lateral equivalente = altura · aLat / g
  const lat = y * aLat / 9.81;
  return { x, y, lat, vuelcoAdelante: x >= 0, vuelcoLateral: Math.abs(lat) >= eq.medioAnchoTrianguloM };
}

/** Índice de estabilidad lateral en curva: 1 = límite de vuelco en el modelo simplificado. */
export function indiceLateral(aLat, cgAlto, eq = EQUIPO) {
  const aCrit = 9.81 * eq.medioAnchoTrianguloM / Math.max(0.3, cgAlto);
  return Math.abs(aLat) / aCrit;
}

/* ---------------------------------------------------------------------------------------------
   Componentes (Escuela de operación). nodo = nombre en Autoelevador_web.glb; off = corrimiento local opcional.
   --------------------------------------------------------------------------------------------- */
export const COMPONENTES = [
  { id: 'mastil', nombre: 'Mástil', nodo: 'Mast_Outer_Stage', off: [0, 1.6, 0],
    que: 'Estructura vertical de dos etapas por la que suben el carro y las horquillas.',
    para: 'Eleva la carga y, al inclinarse, la apoya contra el respaldo.',
    revisar: 'Golpes, soldaduras fisuradas y rieles sin deformaciones.' },
  { id: 'horquillas', nombre: 'Horquillas (palas)', nodo: 'Fork_Left', off: [0, -0.58, 0.8],
    que: 'Las dos palas de acero que entran en los huecos del pallet.',
    para: 'Sostienen la carga. Su separación tiene que coincidir con los huecos.',
    revisar: 'Fisuras en el talón, desgaste, puntas dobladas y trabas de posición.' },
  { id: 'carro', nombre: 'Carro portahorquillas', nodo: 'Fork_Carriage', off: [0, 0.2, 0.05],
    que: 'Placa donde se cuelgan las horquillas; con desplazador lateral.',
    para: 'Sube por el mástil y corre las horquillas a los lados para alinearlas.',
    revisar: 'Movimiento parejo, sin trabas ni ruidos.' },
  { id: 'contrapeso', nombre: 'Contrapeso', nodo: 'Chassis', off: [0, 0.55, -1.75],
    que: 'Masa en la parte trasera del equipo.',
    para: 'Equilibra el momento de la carga sobre el eje delantero (el punto de apoyo).',
    revisar: 'Fijación y que no tenga cargas ni personas encima.' },
  { id: 'techo', nombre: 'Protector superior (techo)', nodo: 'Chassis', off: [0, 2.2, -0.7],
    que: 'Estructura de barras sobre el puesto del conductor.',
    para: 'Protege de objetos que caigan desde arriba. No protege en un vuelco: ahí protege el cinturón.',
    revisar: 'Que no esté doblado ni tenga soldaduras rotas.' },
  { id: 'volante', nombre: 'Volante con perilla', nodo: 'Steering_Wheel',
    que: 'Comando de dirección, con perilla para girar con una mano.',
    para: 'Mueve las ruedas traseras: la cola del equipo barre hacia afuera en las curvas.',
    revisar: 'Juego excesivo o dureza al girar.' },
  { id: 'ruedasTraseras', nombre: 'Eje trasero directriz', nodo: 'Rear_Axle',
    que: 'Eje con pivote central donde giran las ruedas traseras.',
    para: 'Da la dirección y es el tercer vértice del triángulo de estabilidad.',
    revisar: 'Neumáticos, pernos y desgaste.' },
  { id: 'ruedasDelanteras', nombre: 'Ruedas de tracción', nodo: 'Wheel_Front_Left',
    que: 'Ruedas delanteras motrices, bajo el mástil.',
    para: 'Traccionan y cargan casi todo el peso cuando llevás carga.',
    revisar: 'Banda, cortes y objetos incrustados.' },
  { id: 'palancas', nombre: 'Palancas hidráulicas', nodo: 'Lever_Tilt', off: [0, 0.1, 0],
    que: 'Tres palancas: elevar (roja), inclinar (amarilla) y desplazar (celeste).',
    para: 'Comandan el mástil y el carro. Se mueven suave, nunca de golpe.',
    revisar: 'Que vuelvan solas al centro.' },
  { id: 'inversor', nombre: 'Inversor de marcha', nodo: 'Shuttle_Switch',
    que: 'Selector Adelante · Neutro · Reversa.',
    para: 'Elige el sentido. Se cambia con el equipo detenido.',
    revisar: 'Que en Neutro el equipo no avance.' },
  { id: 'llave', nombre: 'Llave de encendido', nodo: 'Key_Ignition',
    que: 'Habilita el sistema eléctrico y la hidráulica.',
    para: 'Al dejar el equipo se apaga y se retira.',
    revisar: 'Indicador de batería al encender.' },
  { id: 'parada', nombre: 'Parada de emergencia', nodo: 'Emergency_Stop',
    que: 'Pulsador rojo tipo hongo.',
    para: 'Corta la tracción y la hidráulica de inmediato.',
    revisar: 'Que corte y que se pueda liberar.' },
  { id: 'pedales', nombre: 'Pedales', nodo: 'Pedal_Accel',
    que: 'Acelerador y freno.',
    para: 'Arranques y frenadas progresivos: la carga sigue de largo si frenás de golpe.',
    revisar: 'Recorrido del freno y freno de estacionamiento.' },
  { id: 'espejos', nombre: 'Espejos', nodo: 'Mirror_Center',
    que: 'Dos laterales y uno convexo central.',
    para: 'Ayudan a ver atrás, pero en reversa igual hay que girar la cabeza y mirar.',
    revisar: 'Limpios y bien orientados.' },
  { id: 'placa', nombre: 'Placa de capacidad', nodo: 'Chassis', off: [0.32, 1.25, -0.55],
    que: 'Chapa con la capacidad nominal a un centro de carga y una altura dados.',
    para: 'Es el límite del equipo. Si el centro de carga es mayor, la capacidad baja.',
    revisar: 'Que esté y se pueda leer.' },
];

/* ---------------------------------------------------------------------------------------------
   Reglas: cada infracción con qué, riesgo, por qué y cómo. gravedad: leve | moderada | grave | critica.
   categoria: seguridad | precision | procedimiento (dónde descuenta puntos).
   --------------------------------------------------------------------------------------------- */
export const REGLAS = {
  velocidad: { titulo: 'Exceso de velocidad', gravedad: 'moderada', categoria: 'seguridad', competencia: 'circulacion', fuente: 'cartel',
    que: 'Circulaste a más de 10 km/h, el máximo de la nave.',
    riesgo: 'Mayor distancia de frenado y menos tiempo para reaccionar ante un peatón o un obstáculo.',
    porque: 'El autoelevador es pesado y frena peor que un auto, sobre todo con carga.',
    como: 'Mirá el velocímetro y dosificá el acelerador: llegar seguro es más rápido que reiniciar.' },
  velocidadPasillo: { titulo: 'Velocidad en el pasillo de estanterías', gravedad: 'moderada', categoria: 'seguridad', competencia: 'circulacion', fuente: 'trav',
    que: 'Entraste al pasillo de las estanterías a más de 5 km/h.',
    riesgo: 'Un golpe a un puntal puede derrumbar la estantería con la carga arriba.',
    porque: 'Cerca de las estanterías hay poco margen lateral y la cola del equipo barre al girar.',
    como: 'Bajá a paso de hombre antes de entrar al pasillo y alineate de lejos.' },
  cargaAlta: { titulo: 'Carga elevada en movimiento', gravedad: 'moderada', categoria: 'seguridad', competencia: 'cargas', fuente: 'trav',
    que: 'Te desplazaste con la carga a más de 0,50 m del piso.',
    riesgo: 'Sube el centro de gravedad: en una curva o frenada el equipo puede volcar o perder la carga.',
    porque: 'La carga se lleva solo a la altura necesaria para no tocar el piso, e inclinada hacia atrás.',
    como: 'Bajá las horquillas a unos 15 cm para circular y elevá solo con el equipo detenido frente a la ubicación.' },
  cargaMuyAlta: { titulo: 'Carga muy alta en movimiento', gravedad: 'grave', categoria: 'seguridad', competencia: 'cargas', fuente: 'apA',
    que: 'Te desplazaste con la carga a más de 1,20 m de altura.',
    riesgo: 'Riesgo serio de vuelco lateral o de caída de la carga sobre alguien.',
    porque: 'Con la carga alta el centro de gravedad combinado se acerca al borde del triángulo de estabilidad.',
    como: 'Detenete, bajá la carga a altura de traslado y recién después movete.' },
  horquillasAltasVacio: { titulo: 'Horquillas altas sin carga', gravedad: 'leve', categoria: 'seguridad', competencia: 'circulacion', fuente: 'trav',
    que: 'Circulaste rápido con las horquillas vacías levantadas.',
    riesgo: 'Las puntas pueden golpear a una persona o enganchar una estructura.',
    porque: 'Sin carga, las horquillas se llevan bajas para que no sean un peligro.',
    como: 'Bajalas antes de arrancar y subilas solo al llegar.' },
  mastilAdelante: { titulo: 'Mástil inclinado hacia adelante', gravedad: 'leve', categoria: 'seguridad', competencia: 'cargas', fuente: 'trav',
    que: 'Llevaste la carga con el mástil inclinado hacia adelante.',
    riesgo: 'La carga puede deslizarse de las horquillas en una frenada.',
    porque: 'Inclinar hacia atrás apoya la carga contra el respaldo y acerca su centro de gravedad al equipo.',
    como: 'Después de tomar la carga, inclinala un poco hacia atrás (Q) antes de circular.' },
  elevarEnMovimiento: { titulo: 'Elevación con el equipo en marcha', gravedad: 'leve', categoria: 'seguridad', competencia: 'cargas', fuente: 'apA',
    que: 'Subiste la carga mientras el autoelevador se movía.',
    riesgo: 'Combina dos movimientos que desestabilizan: el vuelco es más probable.',
    porque: 'Las maniobras de elevación se hacen con el equipo detenido y frenado.',
    como: 'Pará, verificá la alineación y recién ahí elevá.' },
  giroBrusco: { titulo: 'Giro demasiado rápido', gravedad: 'grave', categoria: 'seguridad', competencia: 'circulacion', fuente: 'apA',
    que: 'Giraste cerrado a una velocidad que acercó el equipo al límite de vuelco lateral.',
    riesgo: 'Vuelco lateral: es una de las causas más graves de accidentes con autoelevadores.',
    porque: 'En la curva la fuerza centrífuga corre la resultante del peso hacia el borde del triángulo de estabilidad.',
    como: 'Reducí la velocidad antes de la curva, no durante. Girá el volante de forma pareja.' },
  vuelco: { titulo: 'Riesgo de vuelco: operación detenida', gravedad: 'critica', categoria: 'seguridad', competencia: 'circulacion', fuente: 'apA',
    que: 'La combinación de velocidad, giro y altura de la carga superó el límite de estabilidad del modelo.',
    riesgo: 'En un equipo real esto termina en vuelco. El conductor puede quedar aplastado si intenta saltar.',
    porque: 'La línea de acción del centro de gravedad salió del triángulo de estabilidad.',
    como: 'Carga baja, velocidad baja en las curvas y volante parejo. Si un equipo vuelca: quedate adentro, agarrate fuerte y con el cinturón puesto.' },
  frenadaCarga: { titulo: 'Frenada brusca con carga elevada', gravedad: 'grave', categoria: 'seguridad', competencia: 'cargas', fuente: 'trav',
    que: 'Frenaste fuerte con la carga levantada.',
    riesgo: 'Por inercia la carga sigue hacia adelante y puede caer o hacer cabecear el equipo.',
    porque: 'Arranques y frenadas tienen que ser suaves y progresivos.',
    como: 'Anticipá la frenada y llevá la carga baja e inclinada hacia atrás.' },
  caidaCarga: { titulo: 'Caída de la carga: operación detenida', gravedad: 'critica', categoria: 'seguridad', competencia: 'cargas', fuente: 'trav',
    que: 'La carga se deslizó de las horquillas por una frenada brusca con la carga alta y sin inclinar hacia atrás.',
    riesgo: 'Una carga de cientos de kilos que cae puede matar a una persona y destruye la mercadería.',
    porque: 'La inercia empuja la carga hacia adelante; solo la inclinación hacia atrás y la altura baja la retienen.',
    como: 'Carga baja, mástil inclinado hacia atrás y frenadas progresivas.' },
  choqueEstanteria: { titulo: 'Golpe contra la estantería', gravedad: 'grave', categoria: 'seguridad', competencia: 'cargas', fuente: 'trav',
    que: 'El equipo o la carga golpearon un puntal o un larguero.',
    riesgo: 'Un puntal dañado puede hacer colapsar la estantería entera con la carga arriba.',
    porque: 'Las estanterías se diseñan para cargas verticales, no para golpes laterales.',
    como: 'Acercate despacio, alineado y con margen. Ante un golpe real, se avisa y se inspecciona la estructura.' },
  choqueEstructura: { titulo: 'Golpe contra la estructura', gravedad: 'moderada', categoria: 'seguridad', competencia: 'circulacion', fuente: 'n6',
    que: 'Chocaste una pared, una columna u otro obstáculo fijo.',
    riesgo: 'Daños al equipo y a la instalación; en otra situación pudo ser una persona.',
    porque: 'Hay que mirar siempre en el sentido de la marcha y mantener la vista despejada.',
    como: 'Reducí la velocidad cerca de obstáculos y mirá hacia donde vas, también en reversa.' },
  choquePallet: { titulo: 'Golpe contra un pallet', gravedad: 'moderada', categoria: 'precision', competencia: 'cargas', fuente: 'trav',
    que: 'Empujaste o golpeaste un pallet con las horquillas o el equipo.',
    riesgo: 'Rompe la madera o la mercadería y puede desarmar la carga.',
    porque: 'Las horquillas tienen que entrar rectas por los huecos, sin tocar los tacos.',
    como: 'Alineate a distancia, horquillas a la altura de los huecos y entrá despacio. Corregí con el desplazador.' },
  cono: { titulo: 'Cono derribado', gravedad: 'leve', categoria: 'precision', competencia: 'control', fuente: 'n6',
    que: 'Tiraste un cono del recorrido.',
    riesgo: 'Indica que no estás controlando el barrido de la cola al girar.',
    porque: 'La dirección es trasera: la parte de atrás se abre hacia afuera en las curvas.',
    como: 'Girá antes y más suave, y mirá los espejos para controlar la cola.' },
  ladoCono: { titulo: 'Cono por el lado equivocado', gravedad: 'leve', categoria: 'precision', competencia: 'control', fuente: 'n6',
    que: 'Pasaste un cono por el mismo lado que el anterior.',
    riesgo: 'No se completa el zigzag de control.',
    porque: 'El ejercicio entrena el cambio de lado alternado.',
    como: 'Alterná: un cono por la izquierda, el siguiente por la derecha.' },
  sendaPeatonal: { titulo: 'Circulaste por la senda peatonal', gravedad: 'moderada', categoria: 'seguridad', competencia: 'circulacion', fuente: 'peat',
    que: 'El autoelevador invadió la senda peatonal verde.',
    riesgo: 'Las personas que caminan por la senda no esperan un equipo ahí.',
    porque: 'La separación entre personas y equipos es la primera medida de prevención.',
    como: 'Mantenete en las zonas de circulación de equipos.' },
  cederPaso: { titulo: 'No cediste el paso a un peatón', gravedad: 'grave', categoria: 'seguridad', competencia: 'circulacion', fuente: 'peat',
    que: 'Cruzaste el paso peatonal con una persona cruzando.',
    riesgo: 'Atropello: la causa más frecuente de muertes de peatones en depósitos.',
    porque: 'El peatón tiene prioridad siempre.',
    como: 'Detenete antes de la línea, esperá a que la persona termine de cruzar y recién avanzá.' },
  proximidadPeaton: { titulo: 'Demasiado cerca de un peatón', gravedad: 'grave', categoria: 'seguridad', competencia: 'circulacion', fuente: 'peat',
    que: 'Pasaste a menos de 2 m de una persona sin detenerte.',
    riesgo: 'Un cambio de rumbo de la persona o del equipo y hay contacto.',
    porque: 'Si no hay espacio suficiente se avisa, se para y se espera.',
    como: 'Bajá la velocidad, tocá bocina y pará si la persona está cerca de tu recorrido.' },
  atropello: { titulo: 'Contacto con un peatón: operación detenida', gravedad: 'critica', categoria: 'seguridad', competencia: 'circulacion', fuente: 'peat',
    que: 'El autoelevador tocó a una persona.',
    riesgo: 'Lesiones graves o la muerte.',
    porque: 'Ninguna tarea justifica poner en riesgo a una persona.',
    como: 'Velocidad baja, mirada en el sentido de la marcha, bocina en los cruces y prioridad al peatón.' },
  bocinaCruce: { titulo: 'Sin bocina en el cruce', gravedad: 'leve', categoria: 'procedimiento', competencia: 'circulacion', fuente: 'n4',
    que: 'Entraste al cruce peatonal sin tocar bocina.',
    riesgo: 'Las personas no se enteran de que llega un equipo.',
    porque: 'En cruces y lugares sin visibilidad se baja la velocidad y se toca bocina.',
    como: 'Antes de cada cruce: reducí y tocá bocina (H).' },
  velocidadCruce: { titulo: 'Velocidad alta al llegar al cruce', gravedad: 'leve', categoria: 'seguridad', competencia: 'circulacion', fuente: 'n4',
    que: 'Llegaste al cruce peatonal a más de 5 km/h.',
    riesgo: 'No vas a poder frenar si alguien empieza a cruzar.',
    porque: 'En cruces e intersecciones la norma pide reducir la velocidad.',
    como: 'Bajá a paso de hombre unos metros antes del cruce.' },
  inversionMarcha: { titulo: 'Cambio de sentido en movimiento', gravedad: 'leve', categoria: 'procedimiento', competencia: 'control', fuente: 'trav',
    que: 'Intentaste invertir la marcha sin detener el equipo.',
    riesgo: 'Frena de golpe: la carga se desplaza y la transmisión sufre.',
    porque: 'El sentido se cambia con el equipo detenido.',
    como: 'Frená hasta 0 km/h y después cambiá el inversor.' },
  sobrecarga: { titulo: 'Sobrecarga: operación detenida', gravedad: 'critica', categoria: 'seguridad', competencia: 'cargas', fuente: 'carga',
    que: 'Levantaste una carga mayor que la capacidad del equipo para ese centro de carga.',
    riesgo: 'Vuelco hacia adelante: el momento de la carga supera al del contrapeso.',
    porque: 'La capacidad de la placa vale para su centro de carga; si el centro es mayor, la capacidad baja.',
    como: 'Antes de tomar una carga compará su peso con la capacidad a ese centro de carga. Si excede, no se levanta: se reporta.' },
  sobrecargaSinReporte: { titulo: 'Carga excedida sin reportar', gravedad: 'moderada', categoria: 'procedimiento', competencia: 'procedimientos', fuente: 'carga',
    que: 'Terminaste sin reportar el pallet que excedía la capacidad.',
    riesgo: 'Otro operador puede intentar levantarlo.',
    porque: 'Detectar el problema es la mitad; avisar es la otra.',
    como: 'Usá «Reportar carga excedida» cuando una carga supere la capacidad.' },
};

export const PUNTOS_GRAVEDAD = { leve: 3, moderada: 6, grave: 12, critica: 40 };

/* ---------------------------------------------------------------------------------------------
   Inspección previa (adaptada de la lista diaria de OSHA para autoelevador eléctrico, 1910.178(q)(7)).
   defecto: descripción que aparece si ese ítem sale con falla en la sesión.
   --------------------------------------------------------------------------------------------- */
export const INSPECCION = [
  { id: 'techo', grupo: 'Con la llave apagada', item: 'Protector superior', bien: 'Sin golpes ni soldaduras rotas.', defecto: 'Una barra del techo está doblada hacia adentro.' },
  { id: 'hidraulica', grupo: 'Con la llave apagada', item: 'Cilindros y mangueras hidráulicas', bien: 'Secos, sin pérdidas.', defecto: 'Hay una mancha de aceite fresca bajo el cilindro de elevación.' },
  { id: 'cadenas', grupo: 'Con la llave apagada', item: 'Mástil, cadenas y rodillos', bien: 'Cadenas lubricadas y con tensión pareja.', defecto: 'Una cadena de elevación está más floja que la otra.' },
  { id: 'horquillas', grupo: 'Con la llave apagada', item: 'Horquillas y trabas', bien: 'Sin fisuras, rectas y trabadas.', defecto: 'Se ve una fisura en el talón de la horquilla izquierda.' },
  { id: 'ruedas', grupo: 'Con la llave apagada', item: 'Ruedas y neumáticos', bien: 'Banda pareja, sin cortes.', defecto: 'La rueda trasera derecha tiene un trozo de banda arrancado.' },
  { id: 'bateria', grupo: 'Con la llave apagada', item: 'Batería y conectores', bien: 'Conector firme, cables sanos.', defecto: 'El cable del conector de la batería tiene la aislación pelada.' },
  { id: 'placa', grupo: 'Con la llave apagada', item: 'Placa de capacidad', bien: 'Presente y legible.', defecto: 'La placa de capacidad está despegada y no se lee.' },
  { id: 'cinturon', grupo: 'Con la llave apagada', item: 'Cinturón de seguridad', bien: 'Traba y se desliza bien.', defecto: 'El cinturón no traba.' },
  { id: 'bocina', grupo: 'Con la llave encendida', item: 'Bocina', bien: 'Suena fuerte.', defecto: 'La bocina no suena.' },
  { id: 'frenos', grupo: 'Con la llave encendida', item: 'Freno de servicio y de estacionamiento', bien: 'Frena parejo y retiene.', defecto: 'El pedal de freno baja hasta el fondo.' },
  { id: 'direccion', grupo: 'Con la llave encendida', item: 'Dirección', bien: 'Suave, sin juego.', defecto: 'El volante tiene mucho juego antes de mover las ruedas.' },
  { id: 'mandos', grupo: 'Con la llave encendida', item: 'Elevar, inclinar y desplazar', bien: 'Responden suave y vuelven al centro.', defecto: 'La palanca de elevación no vuelve sola al centro.' },
];

/* Competencias del informe */
export const COMPETENCIAS = {
  control: 'Control del vehículo',
  cargas: 'Manipulación de cargas',
  circulacion: 'Circulación segura',
  procedimientos: 'Procedimientos',
  eficiencia: 'Eficiencia',
};
