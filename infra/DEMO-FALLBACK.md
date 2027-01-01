# Stand-in demo in Argus Prod (while Argus Staging is blocked)

ADR 0462. On 1 Jan 2027 AWS put Argus Staging (241690290339) on an identity hold and refused to start the demo machine.
This runbook brings the **same demo** (`infra/demo`, the invented "Demo Precision Works", its own machine, network and
database) up in Argus Prod (067506874684) for as long as Staging stays blocked, then moves it back.

**Nothing here runs without Nimish's yes** (Nimish chose on 25 Dec to keep the demo out of the Cosmos account, and the
machine costs money).

## Live state (1 Jan 2027)

Applied 13:50 UTC on Nimish's yes, from `~/argus/infra/demo/.fallback/` on his Mac (terraform 20 added, 0 changed,
0 destroyed). Instance `i-045228535c6097eed`, elastic IP `13.232.14.207`, release `8ec0c2a9`. State:
`s3://uptimo-tfstate-067506874684/demo-fallback/terraform.tfstate`. DNS moved 13:52 UTC (change
`C02822332ZIFFCP3YQ8A3`, zone `Z026373110SUW18TLRN8A`); Caddy restarted, certificate valid.

The NS record it replaced (needed to move back): `demo.uptimo.parallaxindia.com.` NS, TTL 300:
`ns-118.awsdns-14.com.`, `ns-1495.awsdns-58.org.`, `ns-1729.awsdns-24.co.uk.`, `ns-671.awsdns-19.net.`

Terraform can't read `aws login` credentials itself: export them first with
`eval "$(aws configure export-credentials --profile uptimo-prod --format env)"`.

Since PR 1354 the module's default size is `t4g.large` with a 30 GB disk (for the manual reader). The stand-in's
`prod.tfvars` must say `instance_type = "t4g.small"` until Nimish picks a size, or the next apply resizes it (and
restarts it). The 30 GB disk is not a variable: the next apply grows the disk in place (about 0.9 US$ a month more).

## What it touches and what it never touches

| Made new in Argus Prod (all named `argus-demo*`)                                                                                                                               | Changed in Argus Prod                                                                                                                                        | Never touched                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| VPC 10.50.0.0/24, subnet, gateway, route table, security group (80/443 only), `t4g.small`, 20 GB disk, elastic IP, role + instance profile, 3 passwords in SSM `/argus-demo/*` | One inline policy `argus-demo-release` added to role `uptimo-deploy` (send a command to the demo machine only). Two DNS records swapped (step 6, one batch). | The Cosmos server, its database, its network, its secret, its terraform state (`infra/terraform`). |

Its terraform state is a separate key (`demo-fallback/terraform.tfstate`), so no plan or destroy here can name a Cosmos
resource. The plan must show **only creates** (step 4 checks it by machine, not by eye).

Cost, approximate (verify in the AWS bill): `t4g.small` in Mumbai 0.0112 US$/h = about 8.2 US$ a month (AWS price list
for Asia Pacific (Mumbai), Linux on-demand, read 1 Jan 2027); public IPv4 0.005 US$/h = about 3.7 US$; 20 GB gp3 about
1.8 US$. About **14 US$ (about ₹1,200) a month**, charged by the hour, so a week costs about 3.3 US$.

## What the stand-in does not have

- **Trials** on the old machine stay there (unreachable). New ones can be made on the stand-in (`reset.sh trial new`).
- **A new demo password.** Terraform makes a random one; Bhaven needs it from Nimish (step 5). Copying the old one out of
  Staging needs Staging reachable and Nimish's yes.
- **No keys:** voice notes use the phone's recogniser (no Sarvam key), no AI (plate reading, lookup), in-app reports stay
  in the database. Each can be added later with `aws ssm put-parameter` (infra/DEMO.md) after Nimish's yes to copy it.
- Tickets typed on the old demo: none matter, the company is rebuilt every night anyway.

## Steps (Nimish's Mac, inside `~/argus`, profile `uptimo-prod`)

Sign in first: `aws login --profile argus-demo` and pick **Argus Management Account**. `uptimo-prod` assumes
`UptimoSetup` in 067506874684. Every local file goes in `infra/demo/.fallback/` (git-ignored).

1. **Check the account and Cosmos before anything:**
   ```bash
   export AWS_PROFILE=uptimo-prod AWS_REGION=ap-south-1
   aws sts get-caller-identity --query Account --output text            # must be 067506874684
   mkdir -p infra/demo/.fallback
   aws ec2 describe-instances --instance-ids i-069ee4610a0ba4961 \
     --query 'Reservations[0].Instances[0].[State.Name,InstanceType,LaunchTime]' --output text > infra/demo/.fallback/cosmos-before.txt
   ```
2. **Save the zone as it is** (the move back restores from this):
   ```bash
   ZONE=$(aws route53 list-hosted-zones-by-name --dns-name uptimo.parallaxindia.com --query 'HostedZones[0].Id' --output text)
   aws route53 list-resource-record-sets --hosted-zone-id "$ZONE" > infra/demo/.fallback/zone-before.json
   jq '.ResourceRecordSets[] | select(.Name | test("demo\\."))' infra/demo/.fallback/zone-before.json
   ```
   Expect one NS record `demo.uptimo.parallaxindia.com.` (the delegation to Staging). Note its TTL: resolvers may keep
   the old delegation that long after step 6.
3. **Files:** the release Cosmos runs now is the image tag (both images are already in Prod's registry):
   ```bash
   TAG=$(curl -fsS https://cosmos.uptimo.parallaxindia.com/api/v1/health | jq -r .commit)
   aws ecr describe-images --repository-name uptimo-server --image-ids imageTag="$TAG" >/dev/null &&
     aws ecr describe-images --repository-name uptimo-web --image-ids imageTag="$TAG" >/dev/null && echo ok
   mkdir -p infra/demo/.fallback && cd infra/demo
   cat > .fallback/backend.hcl <<EOF
   bucket       = "uptimo-tfstate-067506874684"
   key          = "demo-fallback/terraform.tfstate"
   region       = "ap-south-1"
   encrypt      = true
   use_lockfile = true
   EOF
   cat > .fallback/prod.tfvars <<EOF
   billing_email    = "<Caddy certificate email>"
   image_tag        = "$TAG"
   manage_dns       = false
   instance_type    = "t4g.small"
   deploy_role_name = "uptimo-deploy"
   EOF
   ```
4. **Plan and prove it is additions only:**
   ```bash
   terraform init -reconfigure -backend-config=.fallback/backend.hcl
   terraform plan -var-file=.fallback/prod.tfvars -out=.fallback/demo.tfplan
   terraform show -json .fallback/demo.tfplan | jq -r '.resource_changes[] | select(.mode == "managed") | "\(.change.actions|join(",")) \(.address)"'
   terraform show -json .fallback/demo.tfplan | jq -e '[.resource_changes[] | select(.mode == "managed") | .change.actions[]] | all(. == "create")' && echo ONLY-CREATES
   ```
   Stop unless it prints `ONLY-CREATES` and 20 addresses, all under this folder's names (`aws_vpc.demo`, ...,
   `aws_iam_role_policy.deploy_demo[0]`). No `aws_route53_record` may appear (`manage_dns = false`).
5. **Apply** (Nimish's yes): `terraform apply .fallback/demo.tfplan`. First boot builds the company (about 10 minutes).
   The product address still points at Staging; check on the sslip name:
   `curl -fsS https://demo.$(terraform output -raw public_ip | tr . -).sslip.io/api/v1/health` must report `$TAG`.
   Sign in there as `tarak` with the password from `terraform output -raw password_command` (run it). Then check
   Cosmos again: step 1's describe must print the same line as `cosmos-before.txt`.
6. **Move the address** (one batch; Cosmos's own record is not in it):
   ```bash
   IP=$(terraform output -raw public_ip)
   jq --arg ip "$IP" '{Comment:"demo stand-in in Argus Prod",Changes:(
       [.ResourceRecordSets[] | select(.Name=="demo.uptimo.parallaxindia.com." and .Type=="NS") | {Action:"DELETE",ResourceRecordSet:.}]
       + [{Action:"CREATE",ResourceRecordSet:{Name:"demo.uptimo.parallaxindia.com.",Type:"A",TTL:300,ResourceRecords:[{Value:$ip}]}},
          {Action:"CREATE",ResourceRecordSet:{Name:"*.demo.uptimo.parallaxindia.com.",Type:"A",TTL:300,ResourceRecords:[{Value:$ip}]}}])}' \
     .fallback/zone-before.json > .fallback/cutover.json
   cat .fallback/cutover.json      # exactly 1 DELETE (NS demo) and 2 CREATE (A demo, A *.demo)
   aws route53 change-resource-record-sets --hosted-zone-id "$ZONE" --change-batch file://.fallback/cutover.json
   ```
   Then restart Caddy on the stand-in so it fetches the certificate: SSM on the instance,
   `cd /opt/demo && docker compose restart caddy`. Check `https://demo.uptimo.parallaxindia.com/api/v1/health`.
7. **Releases:** GitHub repository variables `DEMO_ACCOUNT=prod` and `DEMO_DOWN=false`. The next merge moves the
   stand-in first, then Cosmos, as before. Don't re-run a deploy just to catch up: it also redeploys Cosmos.

## Move back when Staging is cleared

Set the repository variable `DEMO_HOLD=true` first, then wait for (or cancel) every deploy run already going or queued:
the hold stops new runs only. Set it back to `false` after step 4.

1. Start the Staging demo (`aws ec2 start-instances --instance-ids i-0200581b2bb4b8ca6 --profile argus-staging`).
2. Copy the release Cosmos runs into Staging's registry, because releases stopped pushing there while the stand-in ran:
   `uptimo-server:<tag>` and `uptimo-web:<tag>` from Argus Prod's ECR to Argus Staging's (`docker pull`, `docker tag`,
   `docker push`, `linux/arm64`). Then over SSM on the Staging machine: `sudo /opt/demo/update.sh <tag>`.
3. One batch in Prod's zone, the reverse of step 6: DELETE the two A records, CREATE the NS record saved above (and in
   `zone-before.json`). Restart Caddy on the Staging machine and check `https://demo.uptimo.parallaxindia.com/api/v1/health`.
4. Only then delete the variable `DEMO_ACCOUNT` (or set `staging`): a release in between would move Staging but check
   the health of whichever machine the address points at. The next release goes to Staging again.
5. After a week of the Staging demo working, and Nimish's yes: `terraform destroy -var-file=.fallback/prod.tfvars`
   with `.fallback/backend.hcl`. It removes only what step 5 made, including the `argus-demo-release` policy.

**Undo at any point** before the move back: the same three DNS changes. The Staging machine is untouched by all of this.
