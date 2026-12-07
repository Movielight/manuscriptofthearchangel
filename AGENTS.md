
- Digistore24 purchases provision accounts via the public `digistore-ipn` edge function (verify_jwt=false, verified by sha_sign + DIGISTORE_IPN_PASSPHRASE); orders tracked in `digistore_orders` (service-role only). Why: buyers get access without manual sign-up; refunds ban the account.
