export function firestoreErrorMessage(error: unknown, context: string): string {
  if (isFirebaseCodedError(error)) {
    switch (error.code) {
      case 'permission-denied':
        return `Sin permisos en Firestore para ${context}. Verifica las reglas de seguridad o la sesión del usuario.`;
      case 'not-found':
        return `No se encontró el documento solicitado al ${context}.`;
      case 'unavailable':
        return `Cloud Firestore no está disponible en este momento para ${context}. Verifica tu conexión.`;
      case 'failed-precondition':
        return `Falta un índice o precondición en Firestore para ${context}: ${error.message}`;
      default:
        return `Error de Firestore (${error.code}) al ${context}: ${error.message}`;
    }
  }
  return error instanceof Error
    ? `Error al ${context}: ${error.message}`
    : `Error desconocido en Firestore al ${context}.`;
}

function isFirebaseCodedError(error: unknown): error is Error & { code: string } {
  return (
    error instanceof Error &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
  );
}
