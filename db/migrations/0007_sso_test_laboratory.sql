CREATE TABLE `config_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`protocol` text NOT NULL,
	`name` text NOT NULL,
	`settings_json` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `auth_attempts` ADD `diagnostics_json` text;--> statement-breakpoint
ALTER TABLE `auth_attempts` ADD `config_snapshot_json` text;--> statement-breakpoint
ALTER TABLE `auth_attempts` ADD `request_options_json` text;--> statement-breakpoint
ALTER TABLE `auth_attempts` ADD `validation_status` text DEFAULT 'legacy' NOT NULL;--> statement-breakpoint
ALTER TABLE `auth_attempts` ADD `flow` text DEFAULT 'test' NOT NULL;--> statement-breakpoint
ALTER TABLE `oidc_configs` ADD `active_profile_id` text;--> statement-breakpoint
ALTER TABLE `oidc_configs` ADD `request_options_json` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `saml_configs` ADD `active_profile_id` text;--> statement-breakpoint
ALTER TABLE `saml_configs` ADD `request_options_json` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `saml_request_states` ADD `attempt_id` text;--> statement-breakpoint
ALTER TABLE `saml_request_states` ADD `policy_revision` text;