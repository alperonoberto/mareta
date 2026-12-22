// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyDUQa5y3--dAlPISgr6YaC7cgUifyFmu2Y",
  authDomain: "mareta-2916e.firebaseapp.com",
  projectId: "mareta-2916e",
  storageBucket: "mareta-2916e.firebasestorage.app",
  messagingSenderId: "189755947068",
  appId: "1:189755947068:web:fa798e44b507cbc233ab39",
  measurementId: "G-EV2PZ8MJNQ"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
