// PNG files import as Metro asset ids, the number an Image source takes.
declare module "*.png" {
	const id: number;
	export default id;
}
