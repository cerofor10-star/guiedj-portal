/** Variante del build `demo`: sesión local de demostración, sin llamar al microservicio de login. */
export const AUTH_CONFIG: { modo: 'api' | 'demo'; url: string } = { modo: 'demo', url: '/msedj-login/api/v1/auth' };
