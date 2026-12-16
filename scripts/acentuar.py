# -*- coding: utf-8 -*-
"""Restaura tildes y enes en el modulo de cuerpos (solo palabras inequivocas)."""
import re

PALABRAS = {
    "quien": "quién", "cuando": "cuándo", "como": "cómo", "que": "qué",
    "sesion": "sesión", "sesiones": "sesiones",
    "dueno": "dueño", "duenos": "dueños",
    "pequeno": "pequeño", "pequena": "pequeña", "pequenos": "pequeños", "pequenas": "pequeñas",
    "revision": "revisión", "aprobacion": "aprobación",
    "migracion": "migración", "validacion": "validación", "configuracion": "configuración",
    "aplicacion": "aplicación", "codigo": "código",
    "pagina": "página", "paginas": "páginas", "lineas": "líneas", "linea": "línea",
    "movil": "móvil", "vacio": "vacío", "numero": "número", "numeros": "números",
    "informacion": "información", "contrasena": "contraseña", "contrasenas": "contraseñas",
    "funcion": "función", "creacion": "creación", "decision": "decisión",
    "version": "versión", "ejecucion": "ejecución", "comprobacion": "comprobación",
    "comunicacion": "comunicación", "integracion": "integración",
    "importacion": "importación", "revocacion": "revocación", "justificacion": "justificación",
    "autenticacion": "autenticación", "documentacion": "documentación",
    "proteccion": "protección", "conexion": "conexión", "instalacion": "instalación",
    "diseno": "diseño", "senala": "señala", "senalar": "señalar", "manana": "mañana",
    "esta": "está", "sera": "será", "podra": "podrá", "debera": "deberá",
    "tambien": "también", "despues": "después", "ademas": "además",
    "aqui": "aquí", "asi": "así", "facil": "fácil", "dificil": "difícil",
    "rapido": "rápido", "unico": "único", "unica": "única", "ultimo": "último",
    "categoria": "categoría", "categorias": "categorías",
    "analisis": "análisis", "metodo": "método", "metodos": "métodos",
    "periodo": "período", "practica": "práctica", "practicas": "prácticas",
    "tecnico": "técnico", "tecnica": "técnica", "tecnicas": "técnicas",
    "estandar": "estándar", "logica": "lógica", "publico": "público", "publica": "pública",
    "automatico": "automático", "automatica": "automática", "basico": "básico",
    "minimo": "mínimo", "maximo": "máximo", "termine": "termine",
}

RUTA = "scripts/cuerpos.py"
texto = open(RUTA, encoding="utf-8").read()
cambios = 0

for sin, con in PALABRAS.items():
    # minuscula
    nuevo, n = re.subn(rf"\b{sin}\b", con, texto)
    texto, cambios = nuevo, cambios + n
    # Capitalizada
    cap = sin[0].upper() + sin[1:]
    concap = con[0].upper() + con[1:]
    nuevo, n = re.subn(rf"\b{cap}\b", concap, texto)
    texto, cambios = nuevo, cambios + n

open(RUTA, "w", encoding="utf-8").write(texto)
print(f"reemplazos aplicados: {cambios}")
