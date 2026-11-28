.PHONY: up down logs seed migrate eval-smoke load-test backup restore

up:
	docker compose --profile core up -d --build

down:
	docker compose --profile core --profile obs --profile llm --profile dev down

logs:
	docker compose --profile core logs -f --tail=100

migrate:
	npx prisma migrate deploy

seed:
	npm run seed

eval-smoke:
	cd ai-service && TOKENIZERS_PARALLELISM=false OMP_NUM_THREADS=1 KMP_DUPLICATE_LIB_OK=TRUE python3 -m eval.run --suite d --split test

load-test:
	python3 loadtests/run_load.py --scenario baseline

backup:
	bash scripts/backup.sh

restore:
	bash scripts/restore.sh
