ALTER TABLE `workspace_logins` ADD `policy_revision` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `workspace_sign_in` ADD `revision` text DEFAULT 'initial' NOT NULL;