import { INDUSTRIES } from '@/lib/templates'
export function OrgFields() {
  return <>
    <div className="grid"><label>Business name<small>Your customers see this</small><input name="business" autoComplete="organization" required maxLength={100} /></label>
      <label>Registered legal name<small>As on your registration papers</small><input name="legal_name" required maxLength={200} /></label>
      <label>Your job title<input name="title" autoComplete="organization-title" required maxLength={100} placeholder="Director" /></label>
      <label>Type of business<select name="industry" required defaultValue=""><option value="" disabled>Choose one</option>{Object.entries(INDUSTRIES).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></label></div>
    <label className="check"><input type="checkbox" name="agree" required /><span>I may sign for this business, and I accept the <a href="/legal/terms" target="_blank">Terms of Service</a> and <a href="/legal/dpa" target="_blank">Data Processing Agreement</a> on its behalf.</span></label>
  </>
}
