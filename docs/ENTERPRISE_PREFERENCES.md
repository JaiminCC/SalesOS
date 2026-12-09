# Enterprise preferences

`POST /api/v1/management/enterprise/preferences/save` stores display name, time zone, date format, time format, language, and email opt-in on `user_preferences` for the active tenant and user. Organization time zone, date format, and time format are stored with the security policy. The signed-in Preferences screen reloads the saved display name.
