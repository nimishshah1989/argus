# Uptimo website (https://uptimo.parallaxindia.com)

The public marketing site. Source: `website/` at the repo root (plain HTML, CSS and JavaScript, no build step).
This stack hosts it apart from every app server: a private S3 bucket behind CloudFront, plus one small Lambda for
the "Book a demo" form. It has its own state key, and only *reads* the Route 53 zone that `infra/terraform` owns,
adding the apex A/AAAA records and one certificate check record.

## First time (prod account, from a machine signed in to AWS)

```sh
cd infra/website
cp backend.hcl.example backend.hcl   # set the account id in the bucket name
terraform init -backend-config=backend.hcl
terraform plan                       # expect only new resources, all named uptimo-website*
terraform apply
./deploy.sh                          # uploads website/ and clears the CDN cache
```

The certificate check can take a few minutes during `apply`. CloudFront takes 5 to 15 minutes to go live.

## The form

`POST /api/interest` on the site goes to the Lambda `uptimo-website-form`. It:

- checks the fields (name, company, a phone with 10+ digits, optional email, optional message), drops bot entries
  that fill the hidden `website` field, and refuses posts from other sites;
- keeps a copy of each entry in the private bucket `uptimo-website-leads-<account>` under `entries/YYYY/MM/DD/`;
- emails it through the SNS topic `uptimo-website-leads` to `leads_email` (default bhaven@parallaxindia.com).

**AWS first sends one "AWS Notification - Subscription Confirmation" email to that address. Nothing is emailed
until it is clicked.** Entries are still kept in the bucket meanwhile.

The page only posts when it is served from uptimo.parallaxindia.com (`FORM_ENDPOINT` in `website/site.js`), so
previews never send anything.

## Checks after a deploy

```sh
curl -sI https://uptimo.parallaxindia.com/ | head -1        # HTTP/2 200
curl -s -X POST https://uptimo.parallaxindia.com/api/interest \
  -H 'content-type: application/json' -H 'origin: https://uptimo.parallaxindia.com' \
  -d '{"name":"Test","company":"Website check","phone":"0000000000"}'   # {"ok":true}, and an email arrives
```

Delete test entries from the leads bucket afterwards. If the POST answers 403 from the Lambda itself, the account
may also need `lambda:InvokeFunction` on the function for public URL calls (newer AWS rule); worth checking in the
Lambda console under Configuration, Function URL.

## Changing the site

Edit `website/`, then `./deploy.sh`. No server restarts, and nothing in the app changes.
