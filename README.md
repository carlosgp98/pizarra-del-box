# pizarra-del-box
Proyecto cerrado crossfit


Prototipo de web móvil para CrossFit.

## Funciones
- Foto de la pizarra leída con IA, revisable antes de guardar
- Calendario de entrenos
- RM y marcas del día, con porcentajes y discos por lado
- Perfiles de atleta con foto opcional

## Estado
Todo el código está en `index.html`.

La lectura con IA y los datos compartidos dependen de Claude (`window.claude`) y solo
funcionan en el artifact de claude.ai. Abierto en otro sitio, la app arranca en modo
prueba: no lee fotos y no guarda datos al cerrar.

## Pendiente
- Probar la lectura con una foto real y el guardado compartido
- Backend, registro de usuarios y servicio de IA propios
