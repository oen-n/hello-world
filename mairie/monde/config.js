// ================================================================
//  Réglages du Monde de « Monsieur le Maire »  (à remplir une fois)
// ================================================================
// 1) FIREBASE : sans configuration, le Monde marche en « mode démo » (sur cet appareil seulement).
//    Colle ici l'objet « firebaseConfig » de ta console Firebase (Paramètres du projet → Tes applications → Web).
//    Ces valeurs ne sont pas secrètes : c'est normal qu'elles soient dans le code. La sécurité vient des règles
//    (fichier database.rules.json à coller dans Realtime Database → Règles).
// 2) ADMINS : ton identifiant de joueur (affiché dans l'onglet ⭐ Boutique du Monde) pour pouvoir donner les bonus.
//    Mets-le aussi dans database.rules.json.
// 3) STRIPE : les liens de paiement (Stripe → Liens de paiement). Laisse '' pour cacher un article.
window.MONDE_CONFIG = {
  firebase: null,
  // firebase: {
  //   apiKey: '…',
  //   authDomain: 'ton-projet.firebaseapp.com',
  //   databaseURL: 'https://ton-projet-default-rtdb.europe-west1.firebasedatabase.app',
  //   projectId: 'ton-projet',
  //   appId: '…',
  // },
  admins: [],
  stripe: {
    badge: '',     // ⭐ Badge soutien
    dore: '',      // 👑 Pseudo doré
    statue: '',    // 🗽 Statue dans ta ville
    don: '',       // 💝 Don libre pour soutenir le jeu
  },
};
