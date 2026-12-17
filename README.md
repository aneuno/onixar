# Onixar

Espace personnel pour organiser ses tâches récurrentes, conserver un historique quotidien et suivre ses sessions de concentration.

## Fonctionnalités

- Tâches récurrentes et validations quotidiennes.
- Historique filtrable par catégorie et par année.
- Calendrier d'activité.
- Minuteur Pomodoro.
- Comptes personnels par adresse e-mail.
- Synchronisation des tâches, validations, historique et sessions de concentration avec Supabase.
- Export et import JSON en sauvegarde complémentaire.
- Interface responsive pour ordinateur et mobile.

## Stockage

Les données principales sont stockées dans Supabase, dans une ligne privée associée à chaque compte. Les règles RLS empêchent un utilisateur de lire ou modifier les données d'un autre compte. Le navigateur conserve également une copie locale pour le fonctionnement et la migration initiale.

Pour retrouver ses données sur un autre appareil, se connecter avec le même compte. La suppression des données locales du navigateur n'efface pas les données distantes.

## Authentification

L'inscription utilise une adresse e-mail et un mot de passe. Si la confirmation par e-mail est activée dans Supabase Auth, il faut confirmer l'adresse avant la première connexion.

## Développement

Le projet est un site statique : ouvre `index.html` dans un navigateur ou sers le dossier avec un serveur HTTP local.
