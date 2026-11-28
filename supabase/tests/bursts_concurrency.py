"""Two-connection deletion race against an initialized, disposable local fixture DB.
Run: python3 supabase/tests/bursts_concurrency.py
Requires local Docker container twinkle-bursts-db, database bursts_test, schema
loaded with the repository migrations (or the minimal Bursts test harness).
Never connects to the hosted project; commits synthetic fixtures then cleans up.
"""
import subprocess,time,uuid
u=str(uuid.uuid4())
def psql(q):return subprocess.run(['docker','exec','-i','twinkle-bursts-db','psql','-U','postgres','-d','bursts_test','-v','ON_ERROR_STOP=1','-At'],input=q,text=True,capture_output=True)
seed=psql(f"insert into auth.users(id) values('{u}');insert into public.context_preferences values('{u}',false);insert into public.notes(user_id,content) select '{u}','A distinct landscape observation about project '||i||'.' from generate_series(1,50)i;select set_config('request.jwt.claims','{{\"sub\":\"{u}\"}}',false);select public.bursts_state();")
if seed.returncode: raise Exception(seed.stderr)
auth=f"select set_config('request.jwt.claims','{{\"sub\":\"{u}\"}}',true);"
source=psql(f"select c.note_id from private.burst_accounts a join private.burst_cards c on c.id=a.current_card_id where a.user_id='{u}'").stdout.strip()
a=subprocess.Popen(['docker','exec','-i','twinkle-bursts-db','psql','-U','postgres','-d','bursts_test','-v','ON_ERROR_STOP=1','-At'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
a.stdin.write(f"begin;set local statement_timeout='8s';{auth}select 1 from private.burst_accounts where user_id='{u}' for update;select pg_sleep(1);select public.bursts_state('pass',gen_random_uuid(),current_card_id,revision) from private.burst_accounts where user_id='{u}';commit;");a.stdin.close()
time.sleep(.3)
b=psql(f"begin;set local statement_timeout='8s';delete from public.notes where id='{source}';commit;")
a.wait();err=a.stderr.read()
print('action exit',a.returncode,err,'delete exit',b.returncode,b.stderr)
if not a.returncode and not b.returncode:
 result=psql(f"select count(*) from public.notes where id='{source}';")
 assert result.stdout.strip()=='0', 'Deletion was lost'
print(psql(f"delete from auth.users where id='{u}';").stderr)
if a.returncode or b.returncode:raise SystemExit(1)
