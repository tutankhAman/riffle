CREATE TABLE "activity_windows" (
	"user_id" text NOT NULL,
	"book_id" text NOT NULL,
	"day" text NOT NULL,
	"spans" "int8multirange" NOT NULL,
	CONSTRAINT "activity_windows_user_id_book_id_day_pk" PRIMARY KEY("user_id","book_id","day")
);
--> statement-breakpoint
ALTER TABLE "activity_windows" ADD CONSTRAINT "activity_windows_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_windows" ADD CONSTRAINT "activity_windows_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE no action ON UPDATE no action;