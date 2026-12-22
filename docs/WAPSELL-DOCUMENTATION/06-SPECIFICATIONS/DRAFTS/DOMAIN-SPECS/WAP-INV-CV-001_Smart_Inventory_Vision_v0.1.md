> **Nota de registro (2026-12-22).** Documento entregado por el Owner y registrado tal cual, como **BACKLOG** (fila M38 de [01-SSD-BACKLOG-ROADMAP](../../../00-GOVERNANCE/PROJECT-STATUS/01-SSD-BACKLOG-ROADMAP.md)). No se hizo Discovery AS-IS ni se convirtió al esqueleto `ssd-modulo`. No autoriza código, migraciones ni despliegues (ver §16).
>
> Observaciones contra lo existente, **sin resolver** (se tratan en el Discovery, Fase 0):
> - §5 propone **QZ Tray / ESC-POS** para imprimir. SSD-INV-QR-001 implementó el diálogo del navegador y dejó QZ Tray como siguiente paso (D-INVQR-02, PENDIENTE).
> - §5 dice **React + Vite**. El panel AS-IS es `apps/wapsell-remix` (React Router / Remix, compilado con Vite).
> - §7 propone `InventorySession` e `InventoryCount`. SSD-INV-QR-001 ya creó `SesionInventario`, `ConteoInventario` y `LecturaInventario`. Por la regla de no duplicar mecanismos, el Discovery debe partir de esas tablas.

# WAP-INV-CV-001 — Smart Inventory Vision
## Sistema de Conteo Automatizado de Mercadería mediante CCTV y Visión Artificial Clásica

| Campo | Valor |
|---|---|
| Código | WAP-INV-CV-001 |
| Nombre | Smart Inventory Vision |
| Producto | Wapsell ERP |
| Dominio | Inventory Management |
| Subdominios | Computer Vision, Inventory Counting, CCTV Integration |
| Versión | 0.1 |
| Estado | DRAFT — BACKLOG |
| Prioridad | Media |
| Tipo | Product Initiative |
| Esfuerzo estimado | 6-12 semanas para MVP experimental |
| Arquitectura | Monolito modular + procesamiento local Edge |
| Backend | NestJS |
| Frontend | React + Vite |
| ORM | Prisma |
| Base de datos | PostgreSQL |
| Procesamiento visual | Python + OpenCV |
| IA / Machine Learning | EXCLUIDO |

---

# 1. Contexto y descripción del proyecto

Wapsell propone desarrollar una capacidad de visión artificial que permita aprovechar las cámaras de seguridad existentes en comercios, kioscos, almacenes, supermercados y depósitos para automatizar tareas de observación, conteo y control de mercadería.

El sistema utilizará algoritmos determinísticos de procesamiento digital de imágenes y visión artificial clásica, sin inteligencia artificial, machine learning, deep learning ni redes neuronales.

La solución deberá integrarse con los dominios existentes de Productos, Inventario, Stock y Depósitos.

El objetivo es convertir las cámaras CCTV instaladas en los establecimientos comerciales en una fuente adicional de información operativa para el ERP.

El sistema no pretende reemplazar completamente el inventario tradicional. Funcionará como un mecanismo complementario de observación, conteo y detección de movimientos.

# 2. Objetivos

## 2.1 Objetivo general

Desarrollar un sistema de conteo automatizado de mercadería mediante cámaras CCTV existentes, utilizando algoritmos clásicos de visión artificial e integrando los resultados con el inventario de Wapsell.

## 2.2 Objetivos específicos

- Reutilizar cámaras CCTV, DVR y NVR existentes.
- Permitir conexión mediante RTSP y ONVIF cuando el hardware lo soporte.
- Capturar imágenes y secuencias de video.
- Detectar objetos y regiones de interés.
- Contar objetos visibles mediante algoritmos determinísticos.
- Detectar entradas y salidas de mercadería.
- Implementar líneas virtuales de conteo.
- Analizar ocupación de góndolas y estanterías.
- Detectar cambios visuales en zonas previamente configuradas.
- Generar eventos de inventario.
- Integrar los resultados con las sesiones de inventario.
- Incorporar evidencias visuales auditables.
- Medir precisión y productividad del proceso.

# 3. Alcance funcional

## 3.1 CCTV Integration

Administración e integración de cámaras existentes.

Funciones:

- Registro de cámaras.
- Configuración de conexión RTSP.
- Descubrimiento de dispositivos compatibles mediante ONVIF.
- Registro de DVR/NVR.
- Asociación de cámaras con sucursales y depósitos.
- Configuración de zonas de interés.
- Estado de conectividad.
- Captura periódica de frames.

## 3.2 Video Acquisition

Captura y preparación de imágenes.

Funciones:

- Captura de frames.
- Configuración de frecuencia.
- Selección de resolución.
- Control de calidad.
- Normalización de imágenes.
- Registro de timestamps.
- Administración de errores de captura.

## 3.3 Computer Vision Engine

Motor de procesamiento de imágenes.

Funciones:

- Conversión a escala de grises.
- Reducción de ruido.
- Thresholding.
- Edge Detection.
- Contour Detection.
- Background Subtraction.
- Morphological Operations.
- Watershed Segmentation.
- Optical Flow.
- Template Matching.
- Seguimiento de objetos mediante algoritmos geométricos.

## 3.4 Object Counting

Conteo de objetos visibles.

Funciones:

- Detección de regiones.
- Conteo de componentes conexos.
- Seguimiento entre frames.
- Prevención de conteos duplicados.
- Conteo mediante líneas virtuales.
- Registro de entradas y salidas.
- Validación de resultados.

## 3.5 Shelf Monitoring

Supervisión visual de estanterías y góndolas.

Funciones:

- Definición de zonas.
- Captura periódica.
- Comparación de imágenes.
- Detección de cambios de ocupación.
- Detección de espacios vacíos.
- Identificación de anomalías visuales.
- Generación de alertas.

La detección de espacios vacíos no implica identificación inequívoca de productos ni determinación automática del SKU.

## 3.6 Inventory Integration

Integración con el módulo de Inventario.

Funciones:

- Generación de eventos de conteo.
- Asociación con depósitos y ubicaciones.
- Asociación con productos cuando exista identificación inequívoca.
- Creación de registros de conteo.
- Conciliación con stock teórico.
- Generación de diferencias.
- Aprobación de ajustes.
- Auditoría de operaciones.

## 3.7 Process Intelligence

Medición del rendimiento del sistema.

Indicadores:

- Tiempo promedio de inventario.
- Objetos detectados.
- Objetos contabilizados.
- Tasa de lecturas exitosas.
- Tasa de falsos positivos.
- Diferencias de inventario.
- Productividad por cámara.
- Productividad por ubicación.
- Cantidad de intervenciones manuales.
- Porcentaje de eventos pendientes de validación.

# 4. Fuera de alcance

La primera versión no contempla:

- Inteligencia artificial.
- Machine Learning.
- Deep Learning.
- Redes neuronales convolucionales.
- Reconocimiento semántico de productos.
- Identificación universal de SKU mediante apariencia visual.
- Conteo confiable de mercadería completamente oculta.
- Reconocimiento facial.
- Identificación biométrica de empleados o clientes.
- Automatización de ajustes de stock sin aprobación.
- Reemplazo de los mecanismos existentes de movimientos de inventario.
- Sustitución obligatoria de las cámaras instaladas.

# 5. Arquitectura tecnológica propuesta

| Componente | Tecnología |
|---|---|
| CCTV Integration | RTSP / ONVIF |
| Video Acquisition | FFmpeg |
| Computer Vision | OpenCV |
| Image Processing | Python |
| Object Tracking | Optical Flow / Kalman Filter |
| Backend | NestJS |
| ORM | Prisma |
| Database | PostgreSQL |
| Frontend | React + Vite |
| Edge Processing | Servicio local |
| Printing | QZ Tray / ESC-POS |
| Barcode Reading | ZXing / ZBar |
| QR Generation | QRCode |
| Monitoring | Wapsell Business Intelligence |

## 5.1 Arquitectura general

```mermaid
flowchart TD
    A[CCTV Cameras] --> B[DVR / NVR]
    B --> C[RTSP / ONVIF]
    C --> D[Video Acquisition]
    D --> E[Frame Extraction]
    E --> F[OpenCV Processing Engine]

    F --> G[Object Detection]
    F --> H[Movement Tracking]
    F --> I[Shelf Analysis]

    G --> J[Object Counting]
    H --> J
    I --> K[Occupancy Analysis]

    J --> L[Inventory Events]
    K --> L

    L --> M[NestJS Backend]
    M --> N[Inventory Domain]
    M --> O[Product Domain]
    M --> P[Warehouse Domain]

    N --> Q[Inventory Reconciliation]
    Q --> R[Approval]
    R --> S[Stock Movements]

    M --> T[Process Intelligence]
```

## 5.2 Estrategia de procesamiento Edge

Se recomienda ejecutar el procesamiento de imágenes en infraestructura local del comercio.

Responsabilidades:

- Conexión con cámaras.
- Captura de video.
- Procesamiento de imágenes.
- Conteo preliminar.
- Almacenamiento temporal.
- Envío de eventos a Wapsell.

El backend central recibirá resultados, metadatos y evidencias seleccionadas, evitando transmitir continuamente todos los streams de video.

# 6. Algoritmos de visión artificial

## 6.1 Preprocesamiento

- Grayscale Conversion.
- Gaussian Blur.
- Median Filtering.
- Histogram Equalization.
- Perspective Correction.
- Image Resizing.

## 6.2 Detección

- Canny Edge Detection.
- Adaptive Thresholding.
- Background Subtraction.
- Contour Detection.
- Connected Components.

## 6.3 Segmentación

- Morphological Erosion.
- Morphological Dilation.
- Opening.
- Closing.
- Watershed Segmentation.

## 6.4 Seguimiento

- Optical Flow.
- Kalman Filter.
- Centroid Tracking.
- Object Association.

## 6.5 Conteo

- Line Crossing.
- Region Counting.
- Connected Component Counting.
- Temporal Deduplication.

La selección definitiva de algoritmos deberá basarse en pruebas con cámaras y mercadería reales.

# 7. Modelo de dominio conceptual

Entidades propuestas, sujetas a Discovery AS-IS.

| Entidad | Responsabilidad |
|---|---|
| CameraDevice | Registro de cámaras |
| CameraConnection | Configuración de conexión |
| CameraZone | Zonas de interés |
| VideoCapture | Registro de capturas |
| ImageProcessingJob | Procesamiento de imágenes |
| DetectedObject | Objetos detectados |
| ObjectTrack | Seguimiento temporal |
| InventoryVisionEvent | Eventos de conteo |
| InventorySession | Sesión de inventario |
| InventoryCount | Cantidades por SKU |
| InventoryReconciliation | Conciliación |
| ProcessingEvidence | Evidencia visual |

## 7.1 ERD conceptual

```mermaid
erDiagram
    BUSINESS ||--o{ CAMERA_DEVICE : owns
    CAMERA_DEVICE ||--o{ CAMERA_ZONE : contains
    CAMERA_DEVICE ||--o{ VIDEO_CAPTURE : captures
    VIDEO_CAPTURE ||--o{ IMAGE_PROCESSING_JOB : processes
    IMAGE_PROCESSING_JOB ||--o{ DETECTED_OBJECT : detects
    IMAGE_PROCESSING_JOB ||--o{ OBJECT_TRACK : tracks
    CAMERA_ZONE ||--o{ INVENTORY_VISION_EVENT : generates
    INVENTORY_SESSION ||--o{ INVENTORY_VISION_EVENT : receives
    INVENTORY_SESSION ||--o{ INVENTORY_COUNT : contains
    INVENTORY_SESSION ||--o{ INVENTORY_RECONCILIATION : reconciles
    PRODUCT ||--o{ INVENTORY_COUNT : counted
    WAREHOUSE ||--o{ INVENTORY_SESSION : organizes
```

# 8. Procesos BPMN y flujos funcionales

## 8.1 Proceso de conteo automatizado

```mermaid
flowchart TD
    A[Iniciar monitoreo] --> B[Conectar cámara]
    B --> C{Conexión disponible?}
    C -->|No| D[Registrar error]
    D --> B
    C -->|Sí| E[Capturar frame]
    E --> F[Procesar imagen]
    F --> G[Detectar objetos]
    G --> H[Calcular conteo]
    H --> I{Resultado válido?}
    I -->|No| J[Solicitar revisión]
    I -->|Sí| K[Generar evento]
    J --> L[Validación humana]
    L --> K
    K --> M[Registrar en inventario]
    M --> N[Conciliar cantidades]
    N --> O[Finalizar]
```

## 8.2 Proceso de conciliación

1. Recuperar stock teórico.
2. Recuperar cantidades observadas.
3. Agrupar por ubicación y SKU cuando exista asociación válida.
4. Calcular diferencias.
5. Clasificar resultados.
6. Solicitar validación.
7. Aprobar o rechazar diferencias.
8. Generar movimientos mediante el mecanismo existente.
9. Registrar auditoría.

# 9. Frontend — Vistas del módulo

## 9.1 Dashboard de cámaras

- Cámaras registradas.
- Estado de conexión.
- Última captura.
- Estado del procesamiento.
- Alertas.
- Errores.

## 9.2 Configuración de cámaras

- Registro de dispositivos.
- Conexión RTSP.
- Configuración ONVIF.
- Sucursal.
- Depósito.
- Ubicación.
- Zonas de interés.

## 9.3 Configuración de zonas

- Visualización de imagen.
- Delimitación de polígonos.
- Líneas virtuales.
- Sentido de movimiento.
- Parámetros de detección.
- Guardado de configuración.

## 9.4 Monitor de procesamiento

- Capturas.
- Objetos detectados.
- Trayectorias.
- Conteos.
- Errores.
- Evidencias.

## 9.5 Inventario automatizado

- Sesiones activas.
- Cantidades observadas.
- Cantidades registradas.
- Diferencias.
- Estado de validación.

## 9.6 Conciliación

- Stock teórico.
- Conteo físico.
- Conteo visual.
- Diferencia.
- Evidencia.
- Aprobación.

## 9.7 Historial y auditoría

- Sesiones.
- Eventos.
- Cámaras.
- Operadores.
- Ajustes.
- Evidencias.
- Resultados de procesamiento.

# 10. Seguridad y multi-tenancy

Requisitos:

- Aislamiento estricto por tenant.
- Asociación de cámaras con empresas y sucursales.
- Credenciales cifradas.
- Acceso restringido a streams.
- Protección de endpoints.
- Auditoría de operaciones.
- Control de permisos.
- Retención configurable de imágenes.
- Protección de información personal.
- No transmitir video innecesario a servicios externos.

Las credenciales RTSP no deben almacenarse en texto plano ni exponerse al frontend.

# 11. Integración con Process Intelligence

Eventos sugeridos:

- CAMERA_REGISTERED
- CAMERA_CONNECTED
- CAMERA_DISCONNECTED
- VIDEO_CAPTURE_CREATED
- IMAGE_PROCESSING_STARTED
- IMAGE_PROCESSING_COMPLETED
- OBJECT_DETECTED
- OBJECT_TRACKED
- OBJECT_COUNTED
- INVENTORY_VISION_EVENT_CREATED
- INVENTORY_VARIANCE_DETECTED
- INVENTORY_ADJUSTMENT_APPROVED

Indicadores:

| KPI | Definición |
|---|---|
| Camera Availability | Disponibilidad de cámaras |
| Processing Success Rate | Procesamientos exitosos |
| Detection Precision | Precisión de detección frente a referencia manual |
| Counting Error | Error de conteo |
| Duplicate Count Rate | Frecuencia de duplicaciones |
| Inventory Variance | Diferencias detectadas |
| Manual Intervention Rate | Intervenciones humanas necesarias |
| Processing Latency | Tiempo de procesamiento |

# 12. Roadmap

| Fase | Descripción | Estimación |
|---|---|---|
| 0 | Discovery AS-IS y factibilidad | 1 semana |
| 1 | Integración CCTV | 1-2 semanas |
| 2 | Motor OpenCV | 2-3 semanas |
| 3 | Conteo y tracking | 1-2 semanas |
| 4 | Integración con Inventario | 1 semana |
| 5 | Frontend y monitoreo | 1 semana |
| 6 | Piloto y validación | 1-2 semanas |

Estimación global: 6-12 semanas para MVP experimental, sujeta a disponibilidad del hardware y resultados de pruebas.

# 13. Criterios de aceptación

- Conexión funcional con al menos un dispositivo CCTV compatible.
- Captura periódica de imágenes.
- Procesamiento sin intervención manual permanente.
- Detección de objetos en escenarios homologados.
- Conteo sin duplicaciones dentro de los escenarios validados.
- Registro de eventos con fecha, cámara y zona.
- Integración con sesiones de inventario.
- Conciliación sin modificar stock automáticamente.
- Evidencias visuales.
- Aislamiento multi-tenant.
- Pruebas documentadas de precisión.
- Validación de rendimiento en hardware objetivo.

Los objetivos numéricos de precisión y latencia se definirán durante Discovery y se aprobarán antes de habilitar el piloto.

# 14. Riesgos y limitaciones

| Riesgo | Mitigación |
|---|---|
| Cámaras de baja resolución | Pruebas de factibilidad |
| Iluminación variable | Calibración y normalización |
| Objetos superpuestos | Limitar escenarios homologados |
| Oclusión | Conteo complementario |
| Falsos positivos | Validación humana |
| Pérdida de conexión | Reconexión y monitoreo |
| Alto consumo de CPU | Procesamiento Edge optimizado |
| Identificación incorrecta de SKU | Integración con códigos de barras y QR |
| Privacidad | Minimización y retención controlada |

# 15. Dependencias

- Product Management.
- Inventory Management.
- Warehouse Management.
- Stock Movement.
- Product Identification & QR.
- Process Intelligence.
- Infraestructura de procesamiento local.

# 16. Gobierno y restricciones de implementación

**Estado actual: DRAFT — BACKLOG.**

Este documento constituye una propuesta de producto y arquitectura.

No autoriza:

- Cambios en Prisma.
- Modificaciones en PostgreSQL.
- Creación de nuevas tablas.
- Cambios en contratos productivos.
- Modificaciones en movimientos de stock.
- Despliegues en staging o producción.
- Instalación de servicios en servidores productivos.

Antes de iniciar el desarrollo se requiere:

1. Discovery AS-IS en el repositorio `otrarondamas`.
2. Revisión de los módulos Products, Inventory, Stock y Warehouses.
3. Verificación de entidades y servicios reutilizables.
4. Evaluación del hardware CCTV disponible.
5. Prueba de factibilidad con imágenes reales.
6. Elaboración y aprobación del SSD técnico definitivo.
7. Aprobación explícita de implementación.

# 17. Relación con SSD-INV-QR-001

Este proyecto debe integrarse conceptualmente con la iniciativa de identificación de productos mediante códigos de barras y QR.

La estrategia conjunta será:

- QR y códigos de barras: identificación inequívoca de SKU.
- Escáneres: conteo individual.
- CCTV: observación de movimientos y conteo visual.
- OpenCV: procesamiento de imágenes.
- Inventory Engine: consolidación de cantidades.
- Process Intelligence: análisis y mejora continua.

Ambos proyectos pueden formar parte de una capacidad transversal denominada:

**Smart Inventory & Product Identification.**

# 18. Estado final del proyecto

| Campo | Valor |
|---|---|
| Código | WAP-INV-CV-001 |
| Estado | BACKLOG |
| Prioridad | Media |
| Esfuerzo | 6-12 semanas |
| Implementación | No iniciada |
| Discovery | Pendiente |
| SSD definitivo | Pendiente |
| Validación hardware | Pendiente |
| Aprobación técnica | Pendiente |

---

**Fin del documento.**

*Wapsell — Smart Inventory Vision v0.1*
