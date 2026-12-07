# Efergy

## Presentación

Esta integración trae los monitores de energía **Efergy** (Engage Hub, Elite, e2 con un hub Engage) a
Gladys. Lee la **API en la nube Efergy Engage** con un token de aplicación de su cuenta Engage, como la
integración `efergy` de Home Assistant, y crea un dispositivo Gladys para su hogar:

- la **potencia en directo** del hogar, y la potencia de cada sensor cuando el hub tiene varios (una
  segunda pinza, un canal de producción);
- la **energía** y el **coste** del día, de la semana y del mes;
- la **previsión** del mes (energía y coste) y el **presupuesto mensual** definido en Engage;
- si el **hub está en línea**, y la hora de su **última lectura**.

También ofrece un **widget** para el panel, dos **disparadores de escena** (potencia por encima de un
umbral, hub sin conexión) y una **acción de escena** (el informe de energía, con una frase lista para un
mensaje). La integración es de **solo lectura**: no cambia nada en su hub ni en su cuenta Engage.

> **Desarrollada sin el hardware**: esta integración se escribió a partir de la biblioteca libre
> `pyefergy` y de las respuestas reales de la API publicadas en sus pruebas, sin hub Efergy ni cuenta
> Engage. Sus comentarios son bienvenidos en el foro de Gladys o en las issues de GitHub.
>
> Esta integración no está afiliada a Efergy.

## Requisitos

- Gladys Assistant **5.1.0** o posterior.
- Un hub Efergy conectado a **Efergy Engage** (las lecturas aparecen en la aplicación o el portal web
  Engage).
- Un **token de aplicación** de la cuenta Engage: en el portal web Engage, abra **Settings**, luego **App
  tokens**, y añada un token.
- Acceso a Internet desde Gladys: las lecturas vienen de la nube Efergy (`engage.efergy.com`).

## Configuración

1. En Gladys, abra **Integraciones**, busque **Efergy** (o use **Instalar desde GitHub** con
   `https://github.com/guim31/gladys-efergy`) e instálela.
2. En la **Configuración** de la integración, indique:
   - **Token de aplicación**: el token generado en Engage;
   - **Moneda mostrada**: la moneda de la tarifa de su cuenta Engage (euro por defecto). Efergy calcula los
     costes por sí mismo; Gladys solo muestra esta moneda a su lado;
   - **Intervalo de actualización de la potencia**: de 30 segundos a 5 minutos (1 minuto por defecto, vea
     [Cuotas de la API](#cuotas-de-la-api));
   - **Idioma de los nombres y mensajes**: el idioma de los nombres del nuevo dispositivo y de la frase de
     la acción de escena (francés por defecto).
3. Haga clic en **Probar la conexión**: el mensaje da el número de hubs y de sensores de potencia.
4. Abra la pestaña **Descubrir** y añada el dispositivo **Efergy**. No se lee nada antes de añadirlo.

El token se guarda en la configuración de Gladys de la integración; nunca aparece en los registros.

## Dispositivo

El hogar se convierte en un dispositivo, llamado **Efergy**.

| Función               | Tipo Gladys                 | Unidad | Actualizada       |
| --------------------- | --------------------------- | ------ | ----------------- |
| Potencia              | Sensor de energía, potencia | W      | en cada intervalo |
| Energía de hoy        | Sensor de energía, energía  | kWh    | cada 10 minutos   |
| Energía de la semana  | Sensor de energía, energía  | kWh    | cada 10 minutos   |
| Energía del mes       | Sensor de energía, energía  | kWh    | cada 10 minutos   |
| Coste de hoy          | Moneda                      | moneda | cada 10 minutos   |
| Coste de la semana    | Moneda                      | moneda | cada 10 minutos   |
| Coste del mes         | Moneda                      | moneda | cada 10 minutos   |
| Previsión mes (kWh)   | Sensor de energía, energía  | kWh    | cada 10 minutos   |
| Previsión mes (coste) | Moneda                      | moneda | cada 10 minutos   |
| Presupuesto mensual   | Moneda                      | moneda | cada 10 minutos   |
| Hub en línea          | Entrada (1 = en línea)      |        | en cada intervalo |
| Última lectura        | Texto (`2026-12-07 14:32`)  |        | en cada intervalo |
| Sensor `<sid>`        | Sensor de energía, potencia | W      | en cada intervalo |
| Producción `<sid>`    | Producción de energía, pot. | W      | en cada intervalo |

- El día, la semana y el mes son los de Efergy, en la zona horaria de Gladys. Estos totales vuelven a 0 en
  cada nuevo periodo: se publican como valores de **energía**, no como un índice, para que el seguimiento de
  energía de Gladys no los cuente dos veces.
- Los costes, la previsión y el presupuesto necesitan una **tarifa** y un **presupuesto** definidos en
  Engage; sin ellos, estas funciones quedan vacías.
- Las funciones **sensor** solo existen cuando el hub tiene **varios** sensores de potencia: una por
  sensor, nombrada según su identificador Efergy (`sid`). Un sensor callado desde hace 10 minutos conserva
  su último valor.
- **Hub en línea** pasa a 0 cuando la última lectura tiene más de 10 minutos, o cuando la nube Efergy ya no
  alcanza el hub; la potencia deja entonces de actualizarse.

### Moneda

Gladys conoce tres unidades monetarias: el euro, la libra esterlina y el dólar (cualquier dólar). La
integración escribe una línea en el registro cuando Efergy calcula los costes en otra moneda distinta de la
configurada.

## Widget

Widget **Efergy**: en el panel, añada un widget, elija **Efergy** y seleccione el hogar en su
configuración. Muestra la potencia en directo y la energía del día (siguen cada lectura), los costes del día
y del mes, la previsión del mes, el presupuesto mensual como indicador (verde, naranja desde el 80 %, rojo
desde el 100 %), y si el hub está en línea con la hora de su última lectura. El ajuste **Ocultar** retira
los costes, la previsión, el presupuesto o el estado del hub.

## Disparadores de escena

En el editor de escenas, disparadores «Integraciones»:

- **Efergy: potencia por encima de un umbral**: elija el hogar y un umbral (500 W a 12 kW). La escena
  arranca **una vez** cuando la potencia supera el umbral al subir, y solo puede volver a arrancar cuando la
  potencia ha bajado un 10 % por debajo. Nunca en la primera lectura tras un arranque. Variables: la potencia
  (W) y el umbral (W). A diferencia de un disparador de dispositivo «Potencia superior a 3000 W», no vuelve a
  dispararse en cada lectura mientras la potencia sigue alta.
- **Efergy: hub sin conexión**: la escena arranca una vez cuando el hub deja de enviar lecturas (10 minutos
  sin lectura, o la nube no alcanza el hub). Variables: la hora de la última lectura y los minutos sin
  lectura.

## Acción de escena

**Efergy: informe de energía** (en las acciones «Integraciones» del editor de escenas) lee los totales (de
un minuto como máximo) y los da a los siguientes pasos de la escena:

| Resultado                 |
| ------------------------- |
| Energía de hoy (kWh)      |
| Coste de hoy              |
| Energía del mes (kWh)     |
| Coste del mes             |
| Previsión del mes (coste) |
| Presupuesto gastado (%)   |
| Potencia actual (W)       |
| Frase de resumen          |

La frase dice «Hoy: 38,21 kWh (5,27 €). Este mes: 402,75 kWh (58,90 €). Previsión del mes: 107,54 €.
23,6 % del presupuesto gastado.» en el idioma de la configuración. Un resultado que Efergy no da (sin
tarifa, sin presupuesto) queda vacío; sin ninguna energía, la acción falla (la escena continúa).

## Ejemplos de escenas

- **Demasiada potencia**: disparador **Efergy: potencia por encima de un umbral** a 6 kW → enviar un
  mensaje «6 kW consumidos ({{potencia}} W): ¿el horno y la bomba de calor a la vez?».
- **Hub callado**: disparador **Efergy: hub sin conexión** → enviar un mensaje «El hub Efergy está callado
  desde {{última lectura}}».
- **Informe semanal**: cada domingo a las 20:00 → **Efergy: informe de energía** → enviar la frase de
  resumen.
- **Vigilancia del presupuesto**: cada día a las 21:00 → **Efergy: informe de energía** → «Continuar solo
  si» el presupuesto gastado supera 90 → enviar un mensaje.

## Cuotas de la API

Engage cuenta las llamadas de un token por día (error «calls per day allowed limit»), sin publicar el
límite. La integración de Home Assistant lee sus sensores cada 30 segundos. Esta integración se queda por
debajo:

- la potencia en directo: una llamada por intervalo (1 minuto por defecto, 30 segundos como mínimo), más
  una para los sensores cuando el hub tiene varios;
- la energía, los costes, la previsión y el presupuesto: 8 llamadas cada 10 minutos (o en cada intervalo
  si es más largo);
- el hogar (hubs y sensores) al arrancar, cada 6 horas y a petición (pestaña Descubrir, Probar la
  conexión); nada antes de añadir el dispositivo;
- tras un `HTTP 429`, **ninguna llamada** durante el plazo pedido por Efergy (`Retry-After`), o una pausa
  que se duplica en cada rechazo, hasta 30 minutos;
- tras el límite diario, una pausa de una hora, que se duplica hasta 6 horas;
- tras un token rechazado, ninguna llamada hasta que se guarde de nuevo la configuración.

A 1 minuto, son unas 2.600 llamadas al día (4.000 con varios sensores). La integración solo lee los datos
de su propio hogar, con su token, como la aplicación Engage.

## Solución de problemas

- **«Efergy rechaza el token»**: genere un nuevo token en Engage (Settings, App tokens), péguelo y guarde.
- **«El token alcanzó su límite diario de llamadas»**: elija un intervalo más largo; las lecturas se
  reanudan solas tras la pausa.
- **«La nube de Efergy no responde»**: la integración lo reintenta en cada intervalo; compruebe el acceso
  a Internet de Gladys y que Engage funciona en su aplicación.
- **«Hub en línea» a 0**: el hub no envía nada a Efergy (alimentación, cable de red, pilas del emisor);
  compruebe la aplicación Engage.
- **Costes vacíos**: defina una tarifa en Engage. **Presupuesto vacío**: defina un presupuesto mensual en
  Engage.

Los registros de la integración solo muestran el arranque, la conexión, los problemas y su fin. Cada lectura
aparece en el nivel debug (`LOG_LEVEL=debug`).

## Límites

- **Solo nube**: la integración usa la API Efergy Engage; la radio local de los emisores no se lee.
- **Solo lectura**: nada se controla desde Gladys, el presupuesto y la tarifa se definen en Engage.
- La previsión del mes sigue la respuesta `getForecast` de Efergy, cuya forma mensual no se pudo comprobar
  en una cuenta real.
- El gas, la temperatura y los demás canales que no son de potencia no se leen.
- **Desarrollada sin el hardware**: los valores se comprobaron solo con las respuestas publicadas de la
  API, y la nube Efergy no estaba accesible durante la escritura. Sus comentarios son bienvenidos.
