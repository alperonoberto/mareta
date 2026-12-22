/*
  Configuración web de Firebase. Es pública por diseño: identifica el proyecto, no da acceso a los datos.
  Quien los protege son las reglas de firestore.rules. Aquí nunca va una cuenta de servicio ni un «client secret».
  La app se inicializa en firebase.js; si apiKey está vacío, el juego guarda solo en el navegador.
*/
export const firebaseConfig = {
  apiKey: 'AIzaSyDUQa5y3--dAlPISgr6YaC7cgUifyFmu2Y',
  authDomain: 'mareta-2916e.firebaseapp.com',
  projectId: 'mareta-2916e',
  appId: '1:189755947068:web:fa798e44b507cbc233ab39',
};

/* Clientes OAuth (también públicos) para entrar con Google en las apps. El de iOS sale de GoogleService-Info.plist: CLIENT_ID. */
export const googleClients = {
  web: '189755947068-u0mbi6aun13v9ft3ojrcn4ee26ccr2ce.apps.googleusercontent.com',
  ios: '',
};
