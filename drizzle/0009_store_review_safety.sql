-- ストア審査向けの追加だけ。既存の表・列は消さない。
-- 実行時の正は db/data.ts の ensureDatabase()。このファイルは控え。
ALTER TABLE `members` ADD `terms_agreed_at` text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE TABLE `member_blocks` (
	`blocker_id` text NOT NULL,
	`blocked_id` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`blocker_id`, `blocked_id`),
	FOREIGN KEY (`blocker_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`blocked_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);--> statement-breakpoint
CREATE INDEX `idx_member_blocks_blocked` ON `member_blocks` (`blocked_id`);--> statement-breakpoint
CREATE TABLE `member_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`reporter_id` text NOT NULL,
	`target_kind` text NOT NULL,
	`target_id` text NOT NULL,
	`target_member_id` text NOT NULL,
	`reason` text NOT NULL,
	`details` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`reporter_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_member_reports_unique` ON `member_reports` (`reporter_id`,`target_kind`,`target_id`);--> statement-breakpoint
CREATE INDEX `idx_member_reports_status_created` ON `member_reports` (`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `account_deletion_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`immediate` integer DEFAULT 0 NOT NULL,
	`retained_reasons` text DEFAULT '[]' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`completed_at` text DEFAULT '' NOT NULL,
	`admin_note` text DEFAULT '' NOT NULL
);--> statement-breakpoint
CREATE INDEX `idx_account_deletion_requests_status` ON `account_deletion_requests` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_account_deletion_requests_member` ON `account_deletion_requests` (`member_id`);
