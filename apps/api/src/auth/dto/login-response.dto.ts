export class LoginResponseDto {
  accessToken: string;
  // T-12 fase 5 (D1 §4.4): same value; the web moves to `businessId`.
  businessId: string;
  empresaId: string;
  empresa: {
    id: string;
    nombre: string;
    role: string;
  };
  empresas: Array<{
    id: string;
    nombre: string;
    role: string;
  }>;
  usuario: {
    id: string;
    email: string;
    nombre: string;
    empresaNombre: string;
    permisos: string[];
    fotoUrl: string | null;
    metodoLogin: 'google' | 'password';
    createdAt: string;
    rol: string;
    estadoLegajo: string;
  };
}
