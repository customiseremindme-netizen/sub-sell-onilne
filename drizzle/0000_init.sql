CREATE TABLE `audit_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int,
	`actor` varchar(191) NOT NULL,
	`action` varchar(80) NOT NULL,
	`detail` varchar(500) NOT NULL DEFAULT '',
	`ip` varchar(45),
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `audit_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` int AUTO_INCREMENT NOT NULL,
	`slug` varchar(80) NOT NULL,
	`name` varchar(80) NOT NULL,
	`description` varchar(255),
	`sort` int NOT NULL DEFAULT 0,
	CONSTRAINT `categories_id` PRIMARY KEY(`id`),
	CONSTRAINT `categories_slug` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `counters` (
	`name` varchar(40) NOT NULL,
	`value` int NOT NULL DEFAULT 0,
	CONSTRAINT `counters_name` PRIMARY KEY(`name`)
);
--> statement-breakpoint
CREATE TABLE `coupons` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(32) NOT NULL,
	`type` varchar(8) NOT NULL,
	`value` int NOT NULL,
	`min_paise` int NOT NULL DEFAULT 0,
	`max_discount_paise` int,
	`usage_limit` int,
	`per_user` int NOT NULL DEFAULT 1,
	`used_count` int NOT NULL DEFAULT 0,
	`starts_at` datetime,
	`ends_at` datetime,
	`active` boolean NOT NULL DEFAULT true,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `coupons_id` PRIMARY KEY(`id`),
	CONSTRAINT `coupons_code` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `credit_ledger` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`amount_paise` int NOT NULL,
	`reason` varchar(200) NOT NULL,
	`order_id` int,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `credit_ledger_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `emails` (
	`id` int AUTO_INCREMENT NOT NULL,
	`to_address` varchar(191) NOT NULL,
	`subject` varchar(200) NOT NULL,
	`html` mediumtext NOT NULL,
	`text_body` mediumtext NOT NULL,
	`status` varchar(16) NOT NULL DEFAULT 'queued',
	`attempts` int NOT NULL DEFAULT 0,
	`next_attempt_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`last_error` varchar(300),
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`sent_at` datetime,
	CONSTRAINT `emails_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `faqs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`question` varchar(200) NOT NULL,
	`answer` text NOT NULL,
	`sort` int NOT NULL DEFAULT 0,
	CONSTRAINT `faqs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `grants` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`product_id` int NOT NULL,
	`variant_id` int NOT NULL,
	`order_item_id` int NOT NULL,
	`type` varchar(16) NOT NULL,
	`starts_at` datetime NOT NULL,
	`ends_at` datetime,
	`status` varchar(16) NOT NULL DEFAULT 'active',
	`reminded` tinyint NOT NULL DEFAULT 0,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `grants_id` PRIMARY KEY(`id`),
	CONSTRAINT `grants_item` UNIQUE(`order_item_id`)
);
--> statement-breakpoint
CREATE TABLE `job_runs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`started_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`ms` int NOT NULL,
	`ok` boolean NOT NULL,
	`summary` varchar(500) NOT NULL,
	CONSTRAINT `job_runs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `license_keys` (
	`id` int AUTO_INCREMENT NOT NULL,
	`variant_id` int NOT NULL,
	`value_enc` text NOT NULL,
	`value_hash` varchar(64) NOT NULL,
	`status` varchar(16) NOT NULL DEFAULT 'available',
	`order_item_id` int,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`sold_at` datetime,
	CONSTRAINT `license_keys_id` PRIMARY KEY(`id`),
	CONSTRAINT `keys_unique` UNIQUE(`variant_id`,`value_hash`)
);
--> statement-breakpoint
CREATE TABLE `order_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`order_id` int NOT NULL,
	`product_id` int NOT NULL,
	`variant_id` int NOT NULL,
	`product_name` varchar(120) NOT NULL,
	`variant_name` varchar(80) NOT NULL,
	`type` varchar(16) NOT NULL,
	`qty` int NOT NULL,
	`unit_paise` int NOT NULL,
	`cost_paise` int,
	`duration_days` int,
	`warranty_days` int NOT NULL DEFAULT 0,
	`activation_input` varchar(255),
	`delivery_enc` text,
	`fulfilment` varchar(20) NOT NULL DEFAULT 'pending',
	`delivered_at` datetime,
	CONSTRAINT `order_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` int AUTO_INCREMENT NOT NULL,
	`number` varchar(20) NOT NULL,
	`user_id` int NOT NULL,
	`status` varchar(24) NOT NULL DEFAULT 'pending',
	`email` varchar(191) NOT NULL,
	`subtotal_paise` int NOT NULL,
	`discount_paise` int NOT NULL DEFAULT 0,
	`credit_paise` int NOT NULL DEFAULT 0,
	`total_paise` int NOT NULL,
	`tax_paise` int NOT NULL DEFAULT 0,
	`tax_rate` int NOT NULL DEFAULT 0,
	`coupon_id` int,
	`coupon_code` varchar(32),
	`referrer_id` int,
	`provider` varchar(16) NOT NULL,
	`provider_order_id` varchar(64),
	`provider_payment_id` varchar(64),
	`utr` varchar(40),
	`billing_name` varchar(120) NOT NULL,
	`billing_phone` varchar(20),
	`billing_state` varchar(60),
	`billing_gstin` varchar(15),
	`invoice_no` varchar(32),
	`refunded_paise` int NOT NULL DEFAULT 0,
	`refunded_credit_paise` int NOT NULL DEFAULT 0,
	`admin_note` varchar(500),
	`ip` varchar(45),
	`terms_accepted_at` datetime NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`expires_at` datetime NOT NULL,
	`paid_at` datetime,
	CONSTRAINT `orders_id` PRIMARY KEY(`id`),
	CONSTRAINT `orders_number` UNIQUE(`number`),
	CONSTRAINT `orders_provider_payment` UNIQUE(`provider`,`provider_payment_id`),
	CONSTRAINT `orders_utr` UNIQUE(`utr`)
);
--> statement-breakpoint
CREATE TABLE `pages` (
	`slug` varchar(60) NOT NULL,
	`title` varchar(120) NOT NULL,
	`body` mediumtext NOT NULL,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `pages_slug` PRIMARY KEY(`slug`)
);
--> statement-breakpoint
CREATE TABLE `product_files` (
	`id` int AUTO_INCREMENT NOT NULL,
	`product_id` int NOT NULL,
	`name` varchar(200) NOT NULL,
	`stored_name` varchar(80) NOT NULL,
	`size` int NOT NULL,
	`downloads` int NOT NULL DEFAULT 0,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `product_files_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` int AUTO_INCREMENT NOT NULL,
	`slug` varchar(120) NOT NULL,
	`name` varchar(120) NOT NULL,
	`tagline` varchar(200) NOT NULL DEFAULT '',
	`description` mediumtext NOT NULL,
	`type` varchar(16) NOT NULL,
	`category_id` int,
	`accent` varchar(16) NOT NULL DEFAULT 'plum',
	`image` varchar(120),
	`status` varchar(16) NOT NULL DEFAULT 'draft',
	`featured` boolean NOT NULL DEFAULT false,
	`in_membership` boolean NOT NULL DEFAULT false,
	`activation_prompt` varchar(160),
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `products_id` PRIMARY KEY(`id`),
	CONSTRAINT `products_slug` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `rate_limits` (
	`key` varchar(191) NOT NULL,
	`count` int NOT NULL,
	`reset_at` datetime NOT NULL,
	CONSTRAINT `rate_limits_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
CREATE TABLE `reviews` (
	`id` int AUTO_INCREMENT NOT NULL,
	`product_id` int NOT NULL,
	`user_id` int NOT NULL,
	`rating` tinyint NOT NULL,
	`body` varchar(1000) NOT NULL,
	`status` varchar(16) NOT NULL DEFAULT 'pending',
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `reviews_id` PRIMARY KEY(`id`),
	CONSTRAINT `reviews_once` UNIQUE(`product_id`,`user_id`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`user_id` int NOT NULL,
	`mfa_pending` boolean NOT NULL DEFAULT false,
	`ip` varchar(45),
	`user_agent` varchar(255),
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`last_seen_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`expires_at` datetime NOT NULL,
	CONSTRAINT `sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `sessions_token` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` varchar(60) NOT NULL,
	`value` text NOT NULL,
	CONSTRAINT `settings_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
CREATE TABLE `ticket_messages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`ticket_id` int NOT NULL,
	`user_id` int,
	`is_staff` boolean NOT NULL DEFAULT false,
	`body` text NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `ticket_messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tickets` (
	`id` int AUTO_INCREMENT NOT NULL,
	`number` varchar(16) NOT NULL,
	`user_id` int,
	`name` varchar(120) NOT NULL,
	`email` varchar(191) NOT NULL,
	`order_id` int,
	`category` varchar(24) NOT NULL,
	`subject` varchar(160) NOT NULL,
	`status` varchar(16) NOT NULL DEFAULT 'open',
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `tickets_id` PRIMARY KEY(`id`),
	CONSTRAINT `tickets_number` UNIQUE(`number`)
);
--> statement-breakpoint
CREATE TABLE `tokens` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`type` varchar(16) NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`expires_at` datetime NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `tokens_id` PRIMARY KEY(`id`),
	CONSTRAINT `tokens_hash` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` int AUTO_INCREMENT NOT NULL,
	`email` varchar(191) NOT NULL,
	`name` varchar(120) NOT NULL,
	`phone` varchar(20),
	`password_hash` varchar(255) NOT NULL,
	`role` varchar(16) NOT NULL DEFAULT 'customer',
	`status` varchar(16) NOT NULL DEFAULT 'active',
	`email_verified_at` datetime,
	`totp_secret_enc` varchar(255),
	`totp_enabled_at` datetime,
	`totp_last_step` int,
	`recovery_codes` text,
	`referral_code` varchar(16) NOT NULL,
	`referred_by_id` int,
	`failed_logins` int NOT NULL DEFAULT 0,
	`locked_until` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_email` UNIQUE(`email`),
	CONSTRAINT `users_referral` UNIQUE(`referral_code`)
);
--> statement-breakpoint
CREATE TABLE `variants` (
	`id` int AUTO_INCREMENT NOT NULL,
	`product_id` int NOT NULL,
	`name` varchar(80) NOT NULL,
	`price_paise` int NOT NULL,
	`compare_paise` int,
	`cost_paise` int,
	`duration_days` int,
	`warranty_days` int NOT NULL DEFAULT 0,
	`max_per_order` int NOT NULL DEFAULT 1,
	`sort` int NOT NULL DEFAULT 0,
	`active` boolean NOT NULL DEFAULT true,
	CONSTRAINT `variants_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `webhook_events` (
	`provider` varchar(16) NOT NULL,
	`event_id` varchar(80) NOT NULL,
	`type` varchar(60) NOT NULL,
	`received_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `webhook_events_provider_event_id_pk` PRIMARY KEY(`provider`,`event_id`)
);
--> statement-breakpoint
CREATE INDEX `audit_time` ON `audit_logs` (`created_at`);--> statement-breakpoint
CREATE INDEX `audit_user` ON `audit_logs` (`user_id`);--> statement-breakpoint
CREATE INDEX `credit_user` ON `credit_ledger` (`user_id`);--> statement-breakpoint
CREATE INDEX `credit_order` ON `credit_ledger` (`order_id`);--> statement-breakpoint
CREATE INDEX `emails_queue` ON `emails` (`status`,`next_attempt_at`);--> statement-breakpoint
CREATE INDEX `grants_user` ON `grants` (`user_id`,`status`);--> statement-breakpoint
CREATE INDEX `grants_end` ON `grants` (`status`,`ends_at`);--> statement-breakpoint
CREATE INDEX `jobs_time` ON `job_runs` (`started_at`);--> statement-breakpoint
CREATE INDEX `keys_stock` ON `license_keys` (`variant_id`,`status`);--> statement-breakpoint
CREATE INDEX `keys_item` ON `license_keys` (`order_item_id`);--> statement-breakpoint
CREATE INDEX `items_order` ON `order_items` (`order_id`);--> statement-breakpoint
CREATE INDEX `items_product` ON `order_items` (`product_id`);--> statement-breakpoint
CREATE INDEX `items_fulfilment` ON `order_items` (`fulfilment`);--> statement-breakpoint
CREATE INDEX `orders_provider_order` ON `orders` (`provider_order_id`);--> statement-breakpoint
CREATE INDEX `orders_user` ON `orders` (`user_id`);--> statement-breakpoint
CREATE INDEX `orders_status` ON `orders` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `orders_paid` ON `orders` (`paid_at`);--> statement-breakpoint
CREATE INDEX `files_product` ON `product_files` (`product_id`);--> statement-breakpoint
CREATE INDEX `products_status` ON `products` (`status`);--> statement-breakpoint
CREATE INDEX `products_category` ON `products` (`category_id`);--> statement-breakpoint
CREATE INDEX `reviews_status` ON `reviews` (`status`);--> statement-breakpoint
CREATE INDEX `sessions_user` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `messages_ticket` ON `ticket_messages` (`ticket_id`);--> statement-breakpoint
CREATE INDEX `tickets_user` ON `tickets` (`user_id`);--> statement-breakpoint
CREATE INDEX `tickets_status` ON `tickets` (`status`,`updated_at`);--> statement-breakpoint
CREATE INDEX `tokens_user` ON `tokens` (`user_id`);--> statement-breakpoint
CREATE INDEX `users_referred` ON `users` (`referred_by_id`);--> statement-breakpoint
CREATE INDEX `variants_product` ON `variants` (`product_id`);