CREATE TABLE `recipe_revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`recipe_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`trigger` text NOT NULL,
	`instruction` text,
	`content` text NOT NULL,
	`nutrition_source` text,
	FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `recipe_revisions_recipe_idx` ON `recipe_revisions` (`recipe_id`);