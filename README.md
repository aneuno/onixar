# Onixar

Espace personnel pour organiser ses tâches récurrentes et conserver un historique quotidien.

## Fonctionnalités

- Tâches personnalisables avec répétition par jour de la semaine.
- Validation et annulation des tâches pour chaque date.
- Vue quotidienne avec progression, jours actifs et série actuelle.
- Calendrier annuel en cases colorées, avec consultation des journées passées.
- Historique conservé d'une année à l'autre.
- Export et import des données au format JSON.
- Interface responsive, pensée pour ordinateur et mobile.

## Lancer le site

Le projet est un site statique : ouvre simplement `index.html` dans un navigateur, ou sers le dossier avec un serveur HTTP local.

## Stockage et confidentialité

Les données sont enregistrées dans le `localStorage` du navigateur utilisé. Elles restent sur cet appareil et dans ce navigateur ; elles ne sont pas synchronisées entre appareils et peuvent être perdues si les données du navigateur sont effacées. Utilise régulièrement le bouton d'export pour créer une sauvegarde JSON.

Le dépôt GitHub est privé. Cela ne rend pas automatiquement privé un site publié via un hébergeur : avant tout déploiement public, il faudra mettre en place un véritable contrôle d'accès.
