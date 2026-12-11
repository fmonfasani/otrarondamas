import { Form } from 'react-router';
import { initialsOf } from '~/components/chat/ChatParts';

/**
 * Profile photo (Owner, 2026-12-11): the person's photo (from Google or uploaded) with «Cambiar»
 * and «Quitar». Shared by Mi perfil (panel) and the buyer's account. The page's action handles
 * the intents `foto-subir` (multipart, field `archivo`) and `foto-quitar`.
 */
export function ProfilePhotoField({
  name,
  src,
  busy,
  google,
}: Readonly<{ name: string; src: string | null; busy: boolean; google?: boolean }>) {
  return (
    <div className="ws-profile-photo">
      {src ? (
        <img className="ws-profile-photo__img" src={src} alt={`Foto de ${name}`} />
      ) : (
        <span className="ws-profile-photo__img ws-profile-photo__initials" aria-hidden="true">
          {initialsOf(name)}
        </span>
      )}
      <div className="ws-profile-photo__actions">
        <Form method="post" encType="multipart/form-data" className="ws-profile-photo__form">
          <input type="hidden" name="intent" value="foto-subir" />
          <label className="ws-field">
            <span className="ws-field__label">{src ? 'Cambiar tu foto' : 'Subir una foto'}</span>
            <span className="ws-field__control">
              <input type="file" name="archivo" accept="image/jpeg,image/png,image/webp" required />
            </span>
            <small className="ws-meta">
              JPG, PNG o WebP de hasta 5 MB. Se ve en los chats.
              {google ? ' Si no subís ninguna, usamos la de tu cuenta de Google.' : ''}
            </small>
          </label>
          <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={busy}>
            Guardar foto
          </button>
        </Form>
        {src && (
          <Form method="post">
            <input type="hidden" name="intent" value="foto-quitar" />
            <button className="ws-button ws-button--outline ws-button--auto" type="submit" disabled={busy}>
              Quitar foto
            </button>
          </Form>
        )}
      </div>
    </div>
  );
}
