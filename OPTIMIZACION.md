# Optimización de Faro Motor

Regla: más rápido, haciendo exactamente lo mismo. Rama `claude/project-thread-88r52h`, un commit por mejora. Nada se publica sin el sí de Alejandro.

## Medidas de hoy (26-12-2026, mediana de 3)
Móvil simulado: Pixel 7, procesador 4 veces más lento, 4G. Las fotos (Unsplash) no están incluidas: no se pudieron cargar desde aquí.

| Qué | Móvil | Ordenador |
|---|---|---|
| Portada: se ve algo | 332 ms | 76 ms |
| Portada: peso sin fotos | 70 KB | 70 KB |
| Calendario: de «Ver mi precio» a ver los días, Cal.com real | 729 ms | 622 ms |
| Calendario, con espera fija de 900 ms (primera conexión desde España, estimada) | 1.027 ms | 931 ms |
| Guardar cita (envío simulado) | 850 ms | 820 ms |
| Recalcular precio en cada tecla | 1,8 ms | - |
| Páginas legales y 404 | 132-164 ms, 37-51 KB | - |
| Calculadora interna | 188 ms, 10 KB | - |

Cal.com, por consulta: horas libres 0,19-0,31 s (0,92 s la primera), tipos de cita 0,21-0,32 s. Sus servidores contestan desde EE. UU.
Tests: 0,2 s (`prueba-web.js`). No hay base de datos ni arranque. No hay analítica ni registros de usuarios.

## Lista, por tiempo x veces que pasa
1. [x] Calendario: las horas se piden mientras el cliente escribe la dirección. Se guardan 60 s, por servicio, solo en su página abierta. Si falla una reserva se piden de nuevo.
2. [x] Fotos: portada a calidad 40 (antes 70) y la de «Cómo trabajamos» al tamaño de cada pantalla.
3. [x] Guardar cita: los tipos de cita se piden al entrar en el último paso (valen 10 min y una sola vez).
4. [-] Script de Google: sin cambios. 44 llamadas por reserva web, 38 por clic en «Acepto», 7 en la revisión de cada hora. Solo sobraban 1 o 2; juntar escrituras cambiaría lo que queda guardado si algo falla a mitad. Tiempo real en Google: sin medir.
5. [-] Calculadora y páginas legales: sin cambios, ya abren en menos de 0,2 s.

## Antes y después (mediana de 3, misma prueba)
| Qué | Antes | Después | ¿Se nota? |
|---|---|---|---|
| Calendario, móvil, Cal.com real | 572-650 ms | 97-100 ms | Sí |
| Calendario, ordenador, Cal.com real | 204-622 ms | 19-24 ms | Sí, cuando iba lento |
| Calendario, espera fija de 900 ms, móvil / ordenador | 1.011 / 936 ms | 102 / 31 ms | Sí |
| Lo mismo, sin parar ni un instante en la dirección (caso peor) | 1.027 / 931 ms | 917 / 906 ms | No |
| Foto de portada lista, móvil 4G | 757 ms (420 KB) | 434 ms (209 KB) | A veces |
| Foto de portada lista, ordenador | 410 ms (915 KB) | 308 ms (432 KB) | No |
| Foto de «Cómo trabajamos» | 153 KB | 83 KB | No |
| Guardar cita, envío simulado de 400 ms, móvil / ordenador | 849 / 821 ms | 444 / 422 ms | A veces |

## Comprobado
- Reservas completas inventadas en móvil y ordenador, original contra nuevo: mismo envío a Cal.com, textos, días, horas y orden. Ningún envío real: todos los POST se cortan en la prueba.
- Fallos de red, respuestas desordenadas, dobles toques, cambio de servicio y memoria caducada: sin cruces de servicio.
- `prueba-web.js`: «Todo bien». Capturas en claro y oscuro: iguales a la vista.
- Arreglados tras la revisión: un doble toque en «Ver mi precio» marcaba un día solo; con Cal.com colgado el aviso tardaba el doble.

## Fallos que ya estaban
- Arreglado, en su commit: si fallaba la reserva se perdían el día y la hora, y siempre salía «Esa hora se acaba de ocupar», aunque no fuera verdad. El calendario va encima de este arreglo: para deshacerlo, deshacer antes el calendario.
- Sin tocar: si tras un fallo tampoco cargan las horas, sale ese mismo aviso.

## Sin comprobar
Safari y Firefox, un móvil físico, una reserva real con esta versión y el tiempo del script en Google.
