/**
 * Configuración de autenticación. `api` usa el microservicio msedj-login (JWT con refresh);
 * el build `demo` (auth-config.demo.ts) lo sustituye por la sesión de demostración sin backend.
 * La URL es relativa (el servicio publica bajo /msedj-login): en desarrollo la resuelve proxy.conf.json hacia 127.0.0.1:8080.
 */
export const AUTH_CONFIG: { modo: 'api' | 'demo'; url: string } = { modo: 'api', url: '/msedj-login/api/v1/auth' };
