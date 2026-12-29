CREATE TABLE `workspace_logins` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`member_id` text,
	`protocol` text NOT NULL,
	`claims_json` text NOT NULL,
	`rules_json` text NOT NULL,
	`overall_pass` integer NOT NULL,
	`roles_json` text NOT NULL,
	`expires` integer NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace_sign_in`(`workspace_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `workspace_members`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `workspace_login_expiry` ON `workspace_logins` (`expires`);--> statement-breakpoint
CREATE TABLE `workspace_members` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`protocol` text NOT NULL,
	`issuer` text NOT NULL,
	`subject` text NOT NULL,
	`display_name` text NOT NULL,
	`username` text NOT NULL,
	`admin_assigned` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_member_identity` ON `workspace_members` (`workspace_id`,`protocol`,`issuer`,`subject`);--> statement-breakpoint
CREATE TABLE `workspace_sign_in` (
	`workspace_id` text PRIMARY KEY NOT NULL,
	`domain` text,
	`enabled` integer DEFAULT false NOT NULL,
	`enforce_claims` integer DEFAULT true NOT NULL,
	`admin_role` text DEFAULT 'Admin' NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_sign_in_domain_unique` ON `workspace_sign_in` (`domain`);--> statement-breakpoint
ALTER TABLE `auth_attempts` ADD `saml_meta_json` text;--> statement-breakpoint
ALTER TABLE `workspaces` ADD `last_active_at` integer;--> statement-breakpoint
ALTER TABLE `workspaces` ADD `warning_email_sent_at` integer;