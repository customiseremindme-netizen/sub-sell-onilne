ALTER TABLE `products` ADD `access` varchar(16);--> statement-breakpoint
ALTER TABLE `products` ADD `delivery_time` varchar(60);--> statement-breakpoint
ALTER TABLE `products` ADD `how_to` mediumtext;--> statement-breakpoint
ALTER TABLE `products` ADD `important` mediumtext;--> statement-breakpoint
ALTER TABLE `products` ADD `supplier_note` varchar(500);--> statement-breakpoint
ALTER TABLE `users` ADD `has_password` boolean DEFAULT true NOT NULL;